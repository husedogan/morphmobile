import {Capacitor, SystemBars, SystemBarsStyle} from '@capacitor/core';
/* Roadmap Stage 2 #16: Removed unused AppAutoScaleModePref import and dead appAutoUiScale* fields */
import {
  resolveEffectiveVideoEditorSizing,
  type CornerStylePref,
  type DevColorVisionMode,
  type DevFontFamily,
  type UiScalePref,
  type VideoEditorSizingPrefs,
} from './models';

export interface Palette {
  paper: string;
  sidebar: string;
  surface: string;
  inset: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  accentEnd: string;
}

export interface ThemePreset {
  id: string;
  nameTr: string;
  nameEn: string;
  dark: Palette;
  light: Palette;
}

export interface AppearanceRuntimePrefs {
  uiScale?: UiScalePref;
  cornerStyle?: CornerStylePref;
  reducedMotion?: boolean;
  hapticsEnabled?: boolean;
  expTouchTooltips?: boolean;
  videoEditorSizing?: Partial<VideoEditorSizingPrefs>;
  videoEditorAutoSizing?: boolean;
  devOledBlack?: boolean;
  devCustomAccent?: string | null;
  devCustomAccentEnd?: string | null;
  devCustomPaper?: string | null;
  devCustomSurface?: string | null;
  devCustomInk?: string | null;
  devCustomLine?: string | null;
  devFontFamily?: DevFontFamily;
  devGlobalFontScale?: number;
  devLetterSpacing?: number;
  devGlobalRadius?: number | null;
  devGlassBlur?: number | null;
  devAnimationSpeed?: number;
  devGlobalHueRotate?: number;
  devLayoutWireframe?: boolean;
  devTouchHitboxOverlay?: boolean;
  devPixelGrid?: boolean;
  devCrtScanlines?: boolean;
  devRtlMirror?: boolean;
  devColorVisionMode?: DevColorVisionMode;
  devCustomCss?: string;
}

/**
 * Curated 60-30-10 color system:
 * - 60% Dominant neutral canvas (`paper`, `sidebar` — calm low-saturation field)
 * - 30% Structural surfaces (`surface`, `inset`, `line`, `muted` — <=12% delta in dark, <=7% in light)
 * - 10% High-intent accent (`accent`, `accentEnd` — focused strictly on primary CTAs & active states)
 */
export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'midnight',
    nameTr: 'Gece Yarısı',
    nameEn: 'Midnight',
    dark: {
      paper: '#0D1320',
      sidebar: '#080C15',
      surface: '#162033',
      inset: '#101828',
      ink: '#F4F7FC',
      muted: '#A6B7CE',
      line: '#2A3A52',
      accent: '#F04E7A',
      accentEnd: '#38D4E6',
    },
    light: {
      paper: '#EAEFF6',
      sidebar: '#DFE6F0',
      surface: '#FFFFFF',
      inset: '#E4EAF3',
      ink: '#131D2B',
      muted: '#4B5B70',
      line: '#BFCAD8',
      accent: '#C93059',
      accentEnd: '#0E7C90',
    },
  },
  {
    id: 'oled',
    nameTr: 'Saf Siyah',
    nameEn: 'OLED Black',
    dark: {
      paper: '#000000',
      sidebar: '#04060A',
      surface: '#111621',
      inset: '#090C12',
      ink: '#F8FAFC',
      muted: '#9BA8BC',
      line: '#263042',
      accent: '#38BDF8',
      accentEnd: '#818CF8',
    },
    light: {
      paper: '#ECEFF4',
      sidebar: '#E1E6EE',
      surface: '#FFFFFF',
      inset: '#E6EBF3',
      ink: '#0F172A',
      muted: '#475569',
      line: '#C2CBD8',
      accent: '#0284C7',
      accentEnd: '#4F46E5',
    },
  },
  {
    id: 'aurora',
    nameTr: 'Kutup Işığı',
    nameEn: 'Aurora',
    dark: {
      paper: '#07131E',
      sidebar: '#040B13',
      surface: '#102436',
      inset: '#0B1A28',
      ink: '#F0FAFF',
      muted: '#94B5CC',
      line: '#22425E',
      accent: '#14D9A6',
      accentEnd: '#7C6EF6',
    },
    light: {
      paper: '#E6F1F5',
      sidebar: '#D8E8EE',
      surface: '#FFFFFF',
      inset: '#E0ECF1',
      ink: '#0D2233',
      muted: '#426075',
      line: '#B3CDDB',
      accent: '#0B8A78',
      accentEnd: '#4F46E5',
    },
  },
  {
    id: 'nordic',
    nameTr: 'Kuzey Buzulu',
    nameEn: 'Nordic Frost',
    dark: {
      paper: '#101822',
      sidebar: '#0A1018',
      surface: '#1B2838',
      inset: '#141F2C',
      ink: '#F1F7FC',
      muted: '#9BB4C9',
      line: '#2D4157',
      accent: '#2DD4BF',
      accentEnd: '#60A5FA',
    },
    light: {
      paper: '#EAF2F7',
      sidebar: '#DCE7F0',
      surface: '#FFFFFF',
      inset: '#E2ECF4',
      ink: '#132433',
      muted: '#4A6277',
      line: '#B8CBD9',
      accent: '#0D7A72',
      accentEnd: '#2563EB',
    },
  },
  {
    id: 'sapphire',
    nameTr: 'Safir',
    nameEn: 'Sapphire',
    dark: {
      paper: '#0B1426',
      sidebar: '#070D1B',
      surface: '#162542',
      inset: '#101C34',
      ink: '#F4F7FF',
      muted: '#A3B8D8',
      line: '#2A4169',
      accent: '#4F9CF9',
      accentEnd: '#22D3EE',
    },
    light: {
      paper: '#E8EFFA',
      sidebar: '#DAE5F5',
      surface: '#FFFFFF',
      inset: '#E1EAF7',
      ink: '#13233D',
      muted: '#4B6180',
      line: '#B8C9E2',
      accent: '#1D5FD6',
      accentEnd: '#0891B2',
    },
  },
  {
    id: 'emerald',
    nameTr: 'Zümrüt',
    nameEn: 'Emerald',
    dark: {
      paper: '#0A1914',
      sidebar: '#06110D',
      surface: '#132B23',
      inset: '#0D201A',
      ink: '#F0FBF6',
      muted: '#99C2B3',
      line: '#23493C',
      accent: '#10B981',
      accentEnd: '#22D3EE',
    },
    light: {
      paper: '#E7F3EE',
      sidebar: '#D9EAE3',
      surface: '#FFFFFF',
      inset: '#E0EFE8',
      ink: '#0F2920',
      muted: '#416558',
      line: '#B2CFC2',
      accent: '#05865E',
      accentEnd: '#0891B2',
    },
  },
  {
    id: 'forest',
    nameTr: 'Çam Ormanı',
    nameEn: 'Pine Forest',
    dark: {
      paper: '#0F1810',
      sidebar: '#09100A',
      surface: '#1A291C',
      inset: '#131F15',
      ink: '#F1FAF2',
      muted: '#A0BC9F',
      line: '#2D4430',
      accent: '#4ADE80',
      accentEnd: '#EAB308',
    },
    light: {
      paper: '#EAF2E8',
      sidebar: '#DCE8DA',
      surface: '#FFFFFF',
      inset: '#E3EDE1',
      ink: '#142616',
      muted: '#49634B',
      line: '#B9CEB7',
      accent: '#15803D',
      accentEnd: '#A16207',
    },
  },
  {
    id: 'studio',
    nameTr: 'Stüdyo',
    nameEn: 'Studio',
    /* Roadmap Stage 3D: Improved dark-mode surface/paper/line separation on studio */
    dark: {
      paper: '#09090D',
      sidebar: '#050508',
      surface: '#1A1A24',
      inset: '#12121A',
      ink: '#F8F8FA',
      muted: '#A3A3B3',
      line: '#303040',
      accent: '#F43F5E',
      accentEnd: '#FB923C',
    },
    light: {
      paper: '#EFEFF4',
      sidebar: '#E3E3EB',
      surface: '#FFFFFF',
      inset: '#E9E9F0',
      ink: '#111118',
      muted: '#525263',
      line: '#C9C9D6',
      accent: '#E11D48',
      accentEnd: '#EA580C',
    },
  },
  {
    id: 'sand',
    nameTr: 'Kumtaşı',
    nameEn: 'Sandstone',
    dark: {
      paper: '#1B1611',
      sidebar: '#120E0B',
      surface: '#29221A',
      inset: '#211B15',
      ink: '#FAF5EE',
      muted: '#C2B3A1',
      line: '#453A2E',
      accent: '#F59E0B',
      accentEnd: '#EF6C35',
    },
    light: {
      paper: '#F3EEE5',
      sidebar: '#E8E0D3',
      surface: '#FFFDF9',
      inset: '#ECE5DA',
      ink: '#292017',
      muted: '#665848',
      line: '#CFC3B0',
      accent: '#B45309',
      accentEnd: '#C2410C',
    },
  },
  {
    id: 'copper',
    nameTr: 'Bakır',
    nameEn: 'Copper',
    dark: {
      paper: '#1E1412',
      sidebar: '#140D0C',
      surface: '#2E1F1B',
      inset: '#251916',
      ink: '#FCF4F0',
      muted: '#C8ACA3',
      line: '#4A342E',
      accent: '#FB923C',
      accentEnd: '#F43F5E',
    },
    light: {
      paper: '#F4EBE6',
      sidebar: '#EADCD5',
      surface: '#FFFBF9',
      inset: '#EFE3DC',
      ink: '#2E1D18',
      muted: '#6D524A',
      line: '#D4BEB4',
      accent: '#C2410C',
      accentEnd: '#BE123C',
    },
  },
  {
    id: 'crimson',
    nameTr: 'Karbon Kırmızı',
    nameEn: 'Carbon Red',
    dark: {
      paper: '#131318',
      sidebar: '#0C0C10',
      surface: '#1F2028',
      inset: '#181920',
      ink: '#F8F8FA',
      muted: '#A6AAB8',
      line: '#343644',
      accent: '#EF4444',
      accentEnd: '#EC4899',
    },
    light: {
      paper: '#EFEFF3',
      sidebar: '#E3E4EA',
      surface: '#FFFFFF',
      inset: '#E8E9EF',
      ink: '#181A22',
      muted: '#535869',
      line: '#C5C8D4',
      accent: '#DC2626',
      accentEnd: '#BE185D',
    },
  },
  {
    id: 'ruby',
    nameTr: 'Yakut',
    nameEn: 'Ruby',
    /* Roadmap Stage 3D: Improved dark-mode surface/paper/line separation on ruby */
    dark: {
      paper: '#170B12',
      sidebar: '#0F070C',
      surface: '#2B1824',
      inset: '#20111B',
      ink: '#FCF3F7',
      muted: '#CAAABB',
      line: '#4E3042',
      accent: '#FB7185',
      accentEnd: '#F59E0B',
    },
    light: {
      paper: '#F5ECF0',
      sidebar: '#EBDEE4',
      surface: '#FFFBFD',
      inset: '#EFE4E9',
      ink: '#2D1622',
      muted: '#6C4D5D',
      line: '#D6BCC8',
      accent: '#BE123C',
      accentEnd: '#D97706',
    },
  },
  {
    id: 'sunset',
    nameTr: 'Gün Batımı',
    nameEn: 'Sunset',
    dark: {
      paper: '#1E141C',
      sidebar: '#140C13',
      surface: '#2D1E2A',
      inset: '#241822',
      ink: '#FDF4F8',
      muted: '#CAAEC0',
      line: '#4A3346',
      accent: '#FF7849',
      accentEnd: '#E855B5',
    },
    light: {
      paper: '#F5EBF0',
      sidebar: '#EBDDE4',
      surface: '#FFFBFD',
      inset: '#EFE2E9',
      ink: '#301C28',
      muted: '#6C4E60',
      line: '#D6BDCB',
      accent: '#D94826',
      accentEnd: '#A21CAF',
    },
  },
  {
    id: 'plum',
    nameTr: 'Erik',
    nameEn: 'Plum',
    dark: {
      paper: '#171021',
      sidebar: '#0F0A17',
      surface: '#241A33',
      inset: '#1D1429',
      ink: '#FAF5FF',
      muted: '#BBAACC',
      line: '#3F2F57',
      accent: '#C084FC',
      accentEnd: '#F472B6',
    },
    light: {
      paper: '#F1EBF8',
      sidebar: '#E5DCF0',
      surface: '#FFFFFF',
      inset: '#EAE2F3',
      ink: '#261836',
      muted: '#614F75',
      line: '#CCBBE0',
      accent: '#7E22CE',
      accentEnd: '#DB2777',
    },
  },
  {
    id: 'obsidian',
    nameTr: 'Obsidyen',
    nameEn: 'Obsidian',
    /* Roadmap Stage 3D: Improved dark-mode surface/paper/line separation on obsidian */
    dark: {
      paper: '#100F16',
      sidebar: '#09080E',
      surface: '#201E2C',
      inset: '#181622',
      ink: '#F7F6FC',
      muted: '#B2ADC7',
      line: '#3B3750',
      accent: '#8B5CF6',
      accentEnd: '#38BDF8',
    },
    light: {
      paper: '#ECEBF5',
      sidebar: '#E0DEEE',
      surface: '#FFFFFF',
      inset: '#E5E4F1',
      ink: '#1E1B30',
      muted: '#575270',
      line: '#C2BED9',
      accent: '#6D28D9',
      accentEnd: '#0284C7',
    },
  },
  {
    id: 'nebula',
    nameTr: 'Bulutsu',
    nameEn: 'Nebula',
    dark: {
      paper: '#140F26',
      sidebar: '#0C091A',
      surface: '#21193D',
      inset: '#1A1331',
      ink: '#F8F5FF',
      muted: '#B6AAD4',
      line: '#3B2F63',
      accent: '#EC4899',
      accentEnd: '#6366F1',
    },
    light: {
      paper: '#EFEBF8',
      sidebar: '#E2DBF2',
      surface: '#FFFFFF',
      inset: '#E7E1F4',
      ink: '#22183B',
      muted: '#5B4E7A',
      line: '#C5B8E0',
      accent: '#DB2777',
      accentEnd: '#4F46E5',
    },
  },
  {
    id: 'astral',
    nameTr: 'Yıldızsal',
    nameEn: 'Astral',
    dark: {
      paper: '#0D162B',
      sidebar: '#080E1E',
      surface: '#172647',
      inset: '#111E38',
      ink: '#F4F7FF',
      muted: '#A6B7DB',
      line: '#2D4370',
      accent: '#818CF8',
      accentEnd: '#2DD4BF',
    },
    light: {
      paper: '#E9EEF9',
      sidebar: '#DCE3F4',
      surface: '#FFFFFF',
      inset: '#E2E8F6',
      ink: '#182542',
      muted: '#4E5F82',
      line: '#BAC7E3',
      accent: '#4338CA',
      accentEnd: '#0D9488',
    },
  },
  {
    id: 'monochrome',
    nameTr: 'Monokrom',
    nameEn: 'Monochrome',
    dark: {
      paper: '#101215',
      sidebar: '#090A0C',
      surface: '#1C1F25',
      inset: '#15181D',
      ink: '#F8FAFC',
      muted: '#A1A9B8',
      line: '#343A46',
      accent: '#F8FAFC',
      accentEnd: '#94A3B8',
    },
    light: {
      paper: '#ECEEF2',
      sidebar: '#E0E3E9',
      surface: '#FFFFFF',
      inset: '#E5E8EE',
      ink: '#0F131A',
      muted: '#4D5563',
      line: '#C0C6D1',
      accent: '#111827',
      accentEnd: '#4B5563',
    },
  },
  {
    id: 'onyx',
    nameTr: 'Oniks',
    nameEn: 'Onyx',
    /* Roadmap Stage 3D: Improved dark-mode surface/paper/line separation on onyx */
    dark: {
      paper: '#000000',
      sidebar: '#050404',
      surface: '#1A1713',
      inset: '#100E0B',
      ink: '#FAF6F0',
      muted: '#B8AD9E',
      line: '#383228',
      accent: '#FBBF24',
      accentEnd: '#F97316',
    },
    light: {
      paper: '#F2EFE9',
      sidebar: '#E6E1D7',
      surface: '#FFFFFF',
      inset: '#EAE5DC',
      ink: '#221C14',
      muted: '#5F5546',
      line: '#CCC4B5',
      accent: '#B45309',
      accentEnd: '#EA580C',
    },
  },
  {
    id: 'platinum',
    nameTr: 'Platin',
    nameEn: 'Platinum',
    dark: {
      paper: '#05070B',
      sidebar: '#020306',
      surface: '#121722',
      inset: '#0B0F17',
      ink: '#F4F7FC',
      muted: '#99A7BD',
      line: '#293347',
      accent: '#93C5FD',
      accentEnd: '#C4B5FD',
    },
    light: {
      paper: '#ECF0F7',
      sidebar: '#DFE6F1',
      surface: '#FFFFFF',
      inset: '#E4EAF4',
      ink: '#131D2E',
      muted: '#4B5A73',
      line: '#BDC8DA',
      accent: '#1D4ED8',
      accentEnd: '#6D28D9',
    },
  },
  {
    id: 'bordeaux',
    nameTr: 'Bordo',
    nameEn: 'Bordeaux',
    /* Roadmap Stage 3D: Improved dark-mode surface/paper/line separation on bordeaux */
    dark: {
      paper: '#15090E',
      sidebar: '#0D0509',
      surface: '#2B1620',
      inset: '#200F17',
      ink: '#FCF3F6',
      muted: '#CBAEB9',
      line: '#502C3C',
      accent: '#F43F5E',
      accentEnd: '#C084FC',
    },
    light: {
      paper: '#F4EAEE',
      sidebar: '#EADCE2',
      surface: '#FFFBFD',
      inset: '#EEE2E7',
      ink: '#2B151F',
      muted: '#6A4C59',
      line: '#D4BAC5',
      accent: '#9F1239',
      accentEnd: '#7E22CE',
    },
  },
];

export function getPreset(id: string): ThemePreset {
  const normalizedId = id === 'graphite' ? 'studio' : id;
  return THEME_PRESETS.find((t) => t.id === normalizedId) ?? THEME_PRESETS[0];
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [128, 128, 128];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(r1 + (r2 - r1) * w, g1 + (g2 - g1) * w, b1 + (b2 - b1) * w);
}

function hexLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => c / 255);
  const linear = [r, g, b].map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(lumA: number, lumB: number): number {
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/* Roadmap Stage 3D: High-contrast dark ink (#09090D) for bright accent buttons */
const DARK_INK = '#09090D';
const LIGHT_INK = '#FFFFFF';
const LIGHT_INK_LUM = 1.0;
const DARK_INK_LUM = hexLuminance(DARK_INK);
const DARK_MODE_BRIGHT_ACCENT_THRESHOLD = 0.43;

export function resolveIsDark(mode: 'system' | 'dark' | 'light'): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Deepens overly bright pastel CTA/button fills just enough so crisp white (#FFFFFF)
 * text and icons maintain >= 4.5:1 WCAG AA contrast without turning button labels black.
 */
function ensureWhiteInkSurface(bgHex: string, minRatio = 4.5): string {
  let candidate = bgHex;
  for (let step = 0; step <= 14; step += 1) {
    if (contrastRatio(hexLuminance(candidate), LIGHT_INK_LUM) >= minRatio) {
      return candidate;
    }
    candidate = mixHex(bgHex, '#0B101B', (step + 1) * 0.05);
  }
  return candidate;
}

function ensureDarkInkSurface(bgHex: string, minRatio = 4.5): string {
  let candidate = bgHex;
  for (let step = 0; step <= 14; step += 1) {
    if (contrastRatio(hexLuminance(candidate), DARK_INK_LUM) >= minRatio) {
      return candidate;
    }
    candidate = mixHex(bgHex, '#FFFFFF', (step + 1) * 0.05);
  }
  return candidate;
}

function isNearWhiteAchromatic(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const saturation = max === 0 ? 0 : (max - min) / max;
  return hexLuminance(hex) >= 0.5 && saturation < 0.14;
}

/* Roadmap Stage 3D: Lower bright accent threshold to 0.43 so platinum/sand/aurora/nordic stay vibrant */
export function getAccentButtonAppearance(accentHex: string): {bg: string; ink: string} {
  const useDark =
    hexLuminance(accentHex) >= DARK_MODE_BRIGHT_ACCENT_THRESHOLD || isNearWhiteAchromatic(accentHex);
  return {
    bg: useDark ? ensureDarkInkSurface(accentHex, 4.5) : ensureWhiteInkSurface(accentHex, 4.5),
    ink: useDark ? DARK_INK : LIGHT_INK,
  };
}

/* Roadmap Stage 1 #11: Verify --accent-text contrast against surface, inset, AND blended --accent-soft backgrounds */
function ensureAccentTextContrast(
  accentHex: string,
  surfaceHex: string,
  insetHex: string,
  isDark: boolean,
  softAlpha = isDark ? 0.22 : 0.18
): string {
  const surfaceLum = hexLuminance(surfaceHex);
  const insetLum = hexLuminance(insetHex);
  const softOnSurfaceLum = hexLuminance(mixHex(surfaceHex, accentHex, softAlpha));
  const softOnInsetLum = hexLuminance(mixHex(insetHex, accentHex, softAlpha));
  let candidate = accentHex;
  const targetHex = isDark ? '#FFFFFF' : '#0B101B';
  for (let step = 0; step <= 20; step += 1) {
    const lum = hexLuminance(candidate);
    const minContrast = Math.min(
      contrastRatio(lum, surfaceLum),
      contrastRatio(lum, insetLum),
      contrastRatio(lum, softOnSurfaceLum),
      contrastRatio(lum, softOnInsetLum)
    );
    if (minContrast >= 4.7) {
      return candidate;
    }
    candidate = mixHex(accentHex, targetHex, (step + 1) * 0.05);
  }
  return candidate;
}

/* Roadmap Stage 2 #16 / Stage 3D: Safely derive muted ink contrast when devCustomPaper is set */
function ensureMutedContrast(mutedHex: string, inkHex: string, paperHex: string, surfaceHex: string): string {
  const paperLum = hexLuminance(paperHex);
  const surfaceLum = hexLuminance(surfaceHex);
  let candidate = mutedHex;
  for (let step = 0; step <= 14; step += 1) {
    const lum = hexLuminance(candidate);
    if (Math.min(contrastRatio(lum, paperLum), contrastRatio(lum, surfaceLum)) >= 4.5) {
      return candidate;
    }
    candidate = mixHex(mutedHex, inkHex, (step + 1) * 0.07);
  }
  return candidate;
}

export function applyThemeTokens(
  mode: 'system' | 'dark' | 'light',
  presetId: string,
  appearance?: AppearanceRuntimePrefs
): boolean {
  const isDark = resolveIsDark(mode);
  const basePalette = getPreset(presetId)[isDark ? 'dark' : 'light'];
  const validHex = (v: string | null | undefined): string | null =>
    typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v.trim()) ? v.trim().toUpperCase() : null;
  const customAccent = validHex(appearance?.devCustomAccent);
  const customAccentEnd = validHex(appearance?.devCustomAccentEnd);
  const customPaper = validHex(appearance?.devCustomPaper);
  const customSurface = validHex(appearance?.devCustomSurface);
  const customInk = validHex(appearance?.devCustomInk);
  const customLine = validHex(appearance?.devCustomLine);

  /* Roadmap Stage 2 #16: Wire appearance.devOledBlack in dark mode before custom hex overrides */
  const oledOverrides: Partial<Palette> =
    isDark && appearance?.devOledBlack
      ? {
          paper: '#000000',
          sidebar: '#000000',
          surface: '#070709',
          inset: '#0E0E12',
        }
      : {};

  /* Roadmap Stage 3D: Safely derive surface/inset/muted when devCustomPaper is set without devCustomSurface */
  let customPaperOverrides: Partial<Palette> = {};
  if (customPaper) {
    const paperLum = hexLuminance(customPaper);
    const paperIsDark = paperLum < 0.25;
    const derivedSurface = customSurface
      ? customSurface
      : paperIsDark
        ? mixHex(customPaper, '#FFFFFF', 0.08)
        : mixHex(customPaper, '#FFFFFF', 0.72);
    const derivedInset = customSurface
      ? mixHex(customPaper, customSurface, 0.45)
      : paperIsDark
        ? mixHex(customPaper, '#FFFFFF', 0.04)
        : mixHex(customPaper, '#0B101B', 0.05);
    const fallbackInk =
      customInk ||
      (contrastRatio(hexLuminance(basePalette.ink), paperLum) >= 4.5
        ? basePalette.ink
        : paperIsDark
          ? '#F8FAFC'
          : '#0F172A');
    const derivedMuted = ensureMutedContrast(
      mixHex(fallbackInk, customPaper, 0.34),
      fallbackInk,
      customPaper,
      derivedSurface
    );
    customPaperOverrides = {
      paper: customPaper,
      sidebar: mixHex(customPaper, paperIsDark ? '#000000' : '#0B101B', paperIsDark ? 0.28 : 0.06),
      ...(customSurface ? {} : {surface: derivedSurface}),
      inset: derivedInset,
      ...(customInk ? {} : {ink: fallbackInk}),
      muted: derivedMuted,
      ...(customLine ? {} : {line: mixHex(customPaper, fallbackInk, paperIsDark ? 0.2 : 0.18)}),
    };
  }

  const palette: Palette = {
    ...basePalette,
    ...oledOverrides,
    ...customPaperOverrides,
    ...(customSurface ? {surface: customSurface} : {}),
    ...(customInk ? {ink: customInk} : {}),
    ...(customLine ? {line: customLine} : {}),
    ...(customAccent ? {accent: customAccent} : {}),
    ...(customAccentEnd ? {accentEnd: customAccentEnd} : customAccent ? {accentEnd: customAccent} : {}),
  };

  /* Roadmap Stage 3D: Dark-mode bright accent threshold 0.43 keeps platinum/sand/aurora/nordic/midnight vibrant */
  const brightThreshold = isDark ? DARK_MODE_BRIGHT_ACCENT_THRESHOLD : 0.55;
  const useDarkInkOnLightMono =
    hexLuminance(palette.accent) >= brightThreshold || isNearWhiteAchromatic(palette.accent);
  const accentInk = useDarkInkOnLightMono ? DARK_INK : LIGHT_INK;
  const accentSingleInk = useDarkInkOnLightMono ? DARK_INK : LIGHT_INK;
  const accentBtnStart = useDarkInkOnLightMono
    ? ensureDarkInkSurface(palette.accent, 4.5)
    : ensureWhiteInkSurface(palette.accent, 4.5);
  const accentBtnEnd = useDarkInkOnLightMono
    ? ensureDarkInkSurface(palette.accentEnd, 4.5)
    : ensureWhiteInkSurface(palette.accentEnd, 4.5);
  const softAlpha = isDark ? 0.22 : 0.18;
  const endSoftAlpha = isDark ? 0.2 : 0.16;
  const accentText = ensureAccentTextContrast(
    palette.accent,
    palette.surface,
    palette.inset,
    isDark,
    softAlpha
  );
  const dangerColor = isDark ? '#F87171' : '#DC2626';
  const dangerBtn = ensureWhiteInkSurface(dangerColor, 4.6);
  const dangerInk = LIGHT_INK;
  const sliderThumbBorder = useDarkInkOnLightMono ? DARK_INK : LIGHT_INK;
  const [ar, ag, ab] = hexToRgb(palette.accent);
  const [er, eg, eb] = hexToRgb(palette.accentEnd);
  const accentSoft = `rgba(${ar}, ${ag}, ${ab}, ${softAlpha})`;
  const accentEndSoft = `rgba(${er}, ${eg}, ${eb}, ${endSoftAlpha})`;

  if (typeof document === 'undefined') {
    return isDark;
  }

  const root = document.documentElement;
  const isStudioActive = root.classList.contains('morph-studio-active');
  root.classList.toggle('dark', isDark);
  root.setAttribute('data-theme', isDark ? 'dark' : 'light');
  root.style.colorScheme = isStudioActive ? 'dark' : isDark ? 'dark' : 'light';
  root.style.backgroundColor = isStudioActive ? '#08080A' : palette.paper;
  root.style.setProperty('--paper', palette.paper);
  root.style.setProperty('--sidebar', palette.sidebar);
  root.style.setProperty('--surface', palette.surface);
  root.style.setProperty('--inset', palette.inset);
  root.style.setProperty('--ink', palette.ink);
  root.style.setProperty('--muted', palette.muted);
  root.style.setProperty('--line', palette.line);
  root.style.setProperty('--accent', palette.accent);
  root.style.setProperty('--accent-end', palette.accentEnd);
  root.style.setProperty('--accent-soft', accentSoft);
  root.style.setProperty('--accent-end-soft', accentEndSoft);
  root.style.setProperty('--accent-btn-start', accentBtnStart);
  root.style.setProperty('--accent-btn-end', accentBtnEnd);
  root.style.setProperty('--accent-ink', accentInk);
  root.style.setProperty('--accent-single-ink', accentSingleInk);
  root.style.setProperty('--accent-text', accentText);
  root.style.setProperty('--danger', dangerColor);
  root.style.setProperty('--danger-btn', dangerBtn);
  root.style.setProperty('--danger-ink', dangerInk);
  root.style.setProperty('--slider-thumb-border', sliderThumbBorder);

  if (appearance) {
    const effectiveUiScale = appearance.uiScale ?? 'default';
    const effectiveCorners = appearance.cornerStyle ?? 'balanced';
    root.dataset.uiScale = effectiveUiScale;
    root.dataset.corners = effectiveCorners;
    root.dataset.haptics = appearance.hapticsEnabled === false ? 'off' : 'on';
    root.dataset.touchTooltips = appearance.expTouchTooltips ? 'on' : 'off';
    root.classList.toggle('reduce-motion', Boolean(appearance.reducedMotion));

    // Developer-Only global overrides
    const fontScale =
      typeof appearance.devGlobalFontScale === 'number' && Number.isFinite(appearance.devGlobalFontScale)
        ? Math.max(85, Math.min(120, appearance.devGlobalFontScale))
        : 100;
    if (fontScale !== 100) {
      const basePx =
        effectiveUiScale === 'compact' ? 14.75 : effectiveUiScale === 'large' ? 17.25 : 16;
      root.style.fontSize = `${((basePx * fontScale) / 100).toFixed(2)}px`;
    } else {
      root.style.removeProperty('font-size');
    }

    if (typeof appearance.devGlobalRadius === 'number' && Number.isFinite(appearance.devGlobalRadius)) {
      const rPx = Math.max(0, Math.min(28, Math.round(appearance.devGlobalRadius)));
      root.dataset.devRadius = 'on';
      root.style.setProperty('--dev-radius-3xl', `${rPx}px`);
      root.style.setProperty('--dev-radius-2xl', `${Math.max(0, Math.round(rPx * 0.78))}px`);
      root.style.setProperty('--dev-radius-xl', `${Math.max(0, Math.round(rPx * 0.58))}px`);
    } else {
      delete root.dataset.devRadius;
      root.style.removeProperty('--dev-radius-3xl');
      root.style.removeProperty('--dev-radius-2xl');
      root.style.removeProperty('--dev-radius-xl');
    }

    if (typeof appearance.devGlassBlur === 'number' && Number.isFinite(appearance.devGlassBlur)) {
      const blurPx = Math.max(0, Math.min(24, Math.round(appearance.devGlassBlur)));
      root.dataset.devBlur = 'on';
      root.style.setProperty('--dev-glass-blur', `${blurPx}px`);
    } else {
      delete root.dataset.devBlur;
      root.style.removeProperty('--dev-glass-blur');
    }

    const animSpeed =
      typeof appearance.devAnimationSpeed === 'number' && Number.isFinite(appearance.devAnimationSpeed)
        ? Math.max(0, Math.min(2.5, appearance.devAnimationSpeed))
        : 1;
    if (animSpeed === 0) {
      root.dataset.devAnim = 'instant';
    } else if (animSpeed !== 1) {
      root.dataset.devAnim = 'scaled';
      root.style.setProperty('--dev-anim-dur', `${(0.22 / animSpeed).toFixed(3)}s`);
    } else {
      delete root.dataset.devAnim;
      root.style.removeProperty('--dev-anim-dur');
    }

    if (appearance.devLayoutWireframe) {
      root.dataset.devWireframe = 'on';
    } else {
      delete root.dataset.devWireframe;
    }

    if (appearance.devTouchHitboxOverlay) {
      root.dataset.devHitboxes = 'on';
    } else {
      delete root.dataset.devHitboxes;
    }

    if (appearance.devPixelGrid) {
      root.dataset.devPixelGrid = 'on';
    } else {
      delete root.dataset.devPixelGrid;
    }

    if (appearance.devCrtScanlines) {
      root.dataset.devCrt = 'on';
    } else {
      delete root.dataset.devCrt;
    }

    root.dir = appearance.devRtlMirror ? 'rtl' : 'ltr';

    const fontFam = appearance.devFontFamily ?? 'default';
    if (fontFam !== 'default') {
      root.dataset.devFont = fontFam;
    } else {
      delete root.dataset.devFont;
    }

    const tracking =
      typeof appearance.devLetterSpacing === 'number' && Number.isFinite(appearance.devLetterSpacing)
        ? Math.max(-0.04, Math.min(0.1, appearance.devLetterSpacing))
        : 0;
    if (Math.abs(tracking) >= 0.004) {
      root.dataset.devTracking = 'on';
      root.style.setProperty('--dev-letter-spacing', `${tracking.toFixed(3)}em`);
    } else {
      delete root.dataset.devTracking;
      root.style.removeProperty('--dev-letter-spacing');
    }

    const vision = appearance.devColorVisionMode ?? 'none';
    const hueDeg =
      typeof appearance.devGlobalHueRotate === 'number' && Number.isFinite(appearance.devGlobalHueRotate)
        ? Math.max(0, Math.min(360, Math.round(appearance.devGlobalHueRotate)))
        : 0;
    const filterParts: string[] = [];
    if (vision === 'grayscale') filterParts.push('grayscale(100%)');
    else if (vision === 'high_contrast') filterParts.push('contrast(135%) saturate(118%)');
    else if (vision === 'protanopia') filterParts.push('sepia(28%) hue-rotate(-26deg) saturate(85%)');
    else if (vision === 'deuteranopia') filterParts.push('sepia(22%) hue-rotate(18deg) saturate(82%)');
    else if (vision === 'invert') filterParts.push('invert(92%) hue-rotate(180deg)');
    if (hueDeg > 0 && hueDeg < 360) filterParts.push(`hue-rotate(${hueDeg}deg)`);
    if (filterParts.length > 0) {
      root.dataset.devFilter = 'on';
      root.style.setProperty('--dev-root-filter', filterParts.join(' '));
    } else {
      delete root.dataset.devFilter;
      root.style.removeProperty('--dev-root-filter');
    }

    // Live Custom CSS Injector (<style id="morph-dev-custom-css">)
    const customCss = (appearance.devCustomCss ?? '').trim();
    const styleId = 'morph-dev-custom-css';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (customCss) {
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
      }
      if (styleEl.textContent !== customCss) {
        styleEl.textContent = customCss;
      }
    } else if (styleEl) {
      styleEl.remove();
    }

    const veSizing = resolveEffectiveVideoEditorSizing(
      appearance.videoEditorSizing,
      Boolean(appearance.videoEditorAutoSizing)
    );
    const dockIconPx = Math.round(veSizing.dockTabHeight * 0.36);
    const dockFontPx = (9.5 + ((veSizing.dockTabHeight - 32) / 24) * 2.0).toFixed(1);
    const tlBtnPx = Math.max(22, Math.min(36, veSizing.controlBtnSize - 2));
    const tlBarHPx = Math.max(30, Math.min(44, veSizing.controlBtnSize + 4));
    const tlInnerPx = Math.max(20, Math.min(32, veSizing.controlBtnSize - 6));
    root.style.setProperty('--ve-dock-h', `${veSizing.dockTabHeight}px`);
    root.style.setProperty('--ve-dock-icon', `${dockIconPx}px`);
    root.style.setProperty('--ve-dock-font', `${dockFontPx}px`);
    root.style.setProperty('--ve-btn-size', `${veSizing.controlBtnSize}px`);
    root.style.setProperty('--ve-tl-btn', `${tlBtnPx}px`);
    root.style.setProperty('--ve-tl-bar-h', `${tlBarHPx}px`);
    root.style.setProperty('--ve-tl-inner', `${tlInnerPx}px`);
    // Viewport-safe responsive widths respecting safe-area insets so Varsayılan/Büyük + Mono never clip timecodes, Camera, or timeline tools on 360px+ phones
    const safeAvailW = '(100vw - var(--morph-safe-left, 0px) - var(--morph-safe-right, 0px))';
    root.style.setProperty('--ve-tr-btn-w', `min(${tlBtnPx}px, max(20px, calc((${safeAvailW} - 180px) / 8)))`);
    root.style.setProperty('--ve-tl-btn-w', `min(${tlBtnPx}px, max(20px, calc((${safeAvailW} - 96px) / 9.8)))`);
    root.style.setProperty('--ve-tl-inner-w', `min(${tlInnerPx}px, max(18px, calc((${safeAvailW} - 96px) / 11.5)))`);
    root.style.setProperty('--ve-swatch-size', `${veSizing.colorSwatchSize}px`);
    root.style.setProperty('--ve-grid-cell-h', `${veSizing.watermarkGridHeight}px`);
    const utilBarHPx = Math.max(28, Math.min(44, veSizing.utilityBarHeight));
    const utilBtnPx = Math.max(20, Math.min(34, utilBarHPx - 10));
    const utilTabHPx = Math.max(14, Math.min(22, Math.round(utilBarHPx * 0.48)));
    const tlSidePadPx = Math.max(0, Math.min(24, veSizing.timelineSidePadding));
    root.style.setProperty('--ve-util-h', `${utilBarHPx}px`);
    root.style.setProperty('--ve-util-btn', `${utilBtnPx}px`);
    root.style.setProperty('--ve-util-tab-h', `${utilTabHPx}px`);
    root.style.setProperty('--ve-tl-side-pad', `${tlSidePadPx}px`);
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isStudioActive ? '#08080A' : palette.paper);
  }

  try {
    if (Capacitor.isNativePlatform()) {
      SystemBars.setStyle({
        style: isStudioActive || isDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
      }).catch(() => {});
    }
  } catch {
    // Ignore on non-native runtimes
  }

  return isDark;
}
