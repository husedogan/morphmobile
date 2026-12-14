import {Capacitor, SystemBars, SystemBarsStyle} from '@capacitor/core';
import {
  computeDeviceOptimalCornerStyle,
  resolveEffectiveUiScale,
  resolveEffectiveVideoEditorSizing,
  type AppAutoScaleModePref,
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
  appAutoUiScale?: boolean;
  appAutoScaleMode?: AppAutoScaleModePref;
  appAutoScaleFinePct?: number;
  appAutoScaleCorners?: boolean;
  appAutoSyncVideoEditor?: boolean;
  cornerStyle?: CornerStylePref;
  reducedMotion?: boolean;
  hapticsEnabled?: boolean;
  expTouchTooltips?: boolean;
  expMobileTouchErgonomics?: boolean;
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
      paper: '#101722',
      sidebar: '#0B111B',
      surface: '#182333',
      inset: '#131D2B',
      ink: '#F4F7FC',
      muted: '#AAB8CC',
      line: '#283648',
      accent: '#E94F78',
      accentEnd: '#42C9D9',
    },
    light: {
      paper: '#EDEFF3',
      sidebar: '#E2E7EE',
      surface: '#F8FAFC',
      inset: '#E7ECF2',
      ink: '#182230',
      muted: '#526072',
      line: '#CBD3DD',
      accent: '#C83C60',
      accentEnd: '#2B7A8E',
    },
  },
  {
    id: 'oled',
    nameTr: 'Saf Siyah',
    nameEn: 'OLED Black',
    dark: {
      paper: '#000000',
      sidebar: '#05070A',
      surface: '#10141C',
      inset: '#0A0D13',
      ink: '#F5F7FA',
      muted: '#9AA6B8',
      line: '#222936',
      accent: '#38BDF8',
      accentEnd: '#6366F1',
    },
    light: {
      paper: '#F1F3F6',
      sidebar: '#E6E9EF',
      surface: '#FFFFFF',
      inset: '#EAEFF5',
      ink: '#0F172A',
      muted: '#4B5565',
      line: '#D0D7E2',
      accent: '#0284C7',
      accentEnd: '#4F46E5',
    },
  },
  {
    id: 'aurora',
    nameTr: 'Kutup Işığı',
    nameEn: 'Aurora',
    dark: {
      paper: '#0A131F',
      sidebar: '#060C15',
      surface: '#122133',
      inset: '#0D1928',
      ink: '#F2FAFF',
      muted: '#97B3CC',
      line: '#233C56',
      accent: '#12C49A',
      accentEnd: '#5B67EA',
    },
    light: {
      paper: '#EAF1F6',
      sidebar: '#DDE8F0',
      surface: '#FAFCFE',
      inset: '#E3EDF5',
      ink: '#102336',
      muted: '#49637A',
      line: '#C2D3E2',
      accent: '#0D9488',
      accentEnd: '#4F46E5',
    },
  },
  {
    id: 'nordic',
    nameTr: 'Kuzey Buzulu',
    nameEn: 'Nordic Frost',
    dark: {
      paper: '#121820',
      sidebar: '#0D1219',
      surface: '#1B2430',
      inset: '#151D27',
      ink: '#EEF4FA',
      muted: '#9DB0C3',
      line: '#2A3748',
      accent: '#4FD1C5',
      accentEnd: '#38BDF8',
    },
    light: {
      paper: '#EEF3F7',
      sidebar: '#E2EAF1',
      surface: '#FAFDFE',
      inset: '#E7EEF4',
      ink: '#172330',
      muted: '#526577',
      line: '#C8D5E1',
      accent: '#0F766E',
      accentEnd: '#0369A1',
    },
  },
  {
    id: 'sapphire',
    nameTr: 'Safir',
    nameEn: 'Sapphire',
    dark: {
      paper: '#101927',
      sidebar: '#0B121D',
      surface: '#19273B',
      inset: '#132032',
      ink: '#F4F7FC',
      muted: '#A6B8CE',
      line: '#2B3E57',
      accent: '#56A5F5',
      accentEnd: '#45D0C0',
    },
    light: {
      paper: '#ECF1F7',
      sidebar: '#E0E8F2',
      surface: '#F9FBFE',
      inset: '#E6EDF6',
      ink: '#17263A',
      muted: '#55687F',
      line: '#C7D3E2',
      accent: '#2563EB',
      accentEnd: '#0D9488',
    },
  },
  {
    id: 'emerald',
    nameTr: 'Zümrüt',
    nameEn: 'Emerald',
    dark: {
      paper: '#0F1B17',
      sidebar: '#0A1310',
      surface: '#172923',
      inset: '#12211C',
      ink: '#F1FAF6',
      muted: '#9EBDB1',
      line: '#274239',
      accent: '#34D399',
      accentEnd: '#10B981',
    },
    light: {
      paper: '#EDF3F0',
      sidebar: '#E0EBE6',
      surface: '#F9FCFA',
      inset: '#E5EFEA',
      ink: '#142922',
      muted: '#4C685E',
      line: '#C4D6CE',
      accent: '#0D8A60',
      accentEnd: '#0A6B50',
    },
  },
  {
    id: 'forest',
    nameTr: 'Çam Ormanı',
    nameEn: 'Pine Forest',
    dark: {
      paper: '#111814',
      sidebar: '#0B110E',
      surface: '#19241E',
      inset: '#141D18',
      ink: '#EFF7F1',
      muted: '#9FB5A6',
      line: '#293A30',
      accent: '#57C96B',
      accentEnd: '#22A06B',
    },
    light: {
      paper: '#EEF2EE',
      sidebar: '#E2E9E3',
      surface: '#F9FBF9',
      inset: '#E7EDE8',
      ink: '#17251C',
      muted: '#516558',
      line: '#C8D5CB',
      accent: '#1F7A4C',
      accentEnd: '#166534',
    },
  },
  {
    id: 'studio',
    nameTr: 'Stüdyo',
    nameEn: 'Studio',
    dark: {
      paper: '#08080A',
      sidebar: '#0B0B0E',
      surface: '#141418',
      inset: '#0F0F13',
      ink: '#F5F5F7',
      muted: '#9A9AA6',
      line: '#24242C',
      accent: '#F43F5E',
      accentEnd: '#FB7185',
    },
    light: {
      paper: '#F4F4F6',
      sidebar: '#EAEAEF',
      surface: '#FFFFFF',
      inset: '#EFEFF3',
      ink: '#0E0E12',
      muted: '#575762',
      line: '#DBDCE2',
      accent: '#E11D48',
      accentEnd: '#F43F5E',
    },
  },
  {
    id: 'sand',
    nameTr: 'Kumtaşı',
    nameEn: 'Sandstone',
    dark: {
      paper: '#1A1714',
      sidebar: '#13100E',
      surface: '#25211C',
      inset: '#1F1B17',
      ink: '#F8F4EE',
      muted: '#B9AEA1',
      line: '#3A332B',
      accent: '#E09F5A',
      accentEnd: '#C67D3B',
    },
    light: {
      paper: '#F2EFE9',
      sidebar: '#E7E2D9',
      surface: '#FCFBF8',
      inset: '#ECE7DF',
      ink: '#29231C',
      muted: '#665C50',
      line: '#D5CEC2',
      accent: '#9A5B1F',
      accentEnd: '#7C4416',
    },
  },
  {
    id: 'copper',
    nameTr: 'Bakır',
    nameEn: 'Copper',
    dark: {
      paper: '#1D1614',
      sidebar: '#140F0E',
      surface: '#2A201D',
      inset: '#221A18',
      ink: '#FAF3F0',
      muted: '#C1ABA4',
      line: '#41322E',
      accent: '#F08C64',
      accentEnd: '#D96846',
    },
    light: {
      paper: '#F4EEEA',
      sidebar: '#E9DFD9',
      surface: '#FCF9F7',
      inset: '#EDE5DF',
      ink: '#2D201C',
      muted: '#6A544E',
      line: '#D8C8C0',
      accent: '#C0502C',
      accentEnd: '#9A3B20',
    },
  },
  {
    id: 'crimson',
    nameTr: 'Karbon Kırmızı',
    nameEn: 'Carbon Red',
    dark: {
      paper: '#141519',
      sidebar: '#0E0F12',
      surface: '#1E2026',
      inset: '#181A1F',
      ink: '#F6F6F8',
      muted: '#A5AAB6',
      line: '#30333D',
      accent: '#F43F5E',
      accentEnd: '#E11D48',
    },
    light: {
      paper: '#F0F0F3',
      sidebar: '#E4E5EA',
      surface: '#FAFAFC',
      inset: '#E9EAEF',
      ink: '#191B22',
      muted: '#585D6B',
      line: '#CFD2DC',
      accent: '#BE123C',
      accentEnd: '#9F1239',
    },
  },
  {
    id: 'ruby',
    nameTr: 'Yakut',
    nameEn: 'Ruby',
    dark: {
      paper: '#111A28',
      sidebar: '#0B121D',
      surface: '#1A273B',
      inset: '#141F30',
      ink: '#F6F4F7',
      muted: '#A6B3C6',
      line: '#2C3E57',
      accent: '#F07185',
      accentEnd: '#C83759',
    },
    light: {
      paper: '#EDEFF2',
      sidebar: '#E1E5EC',
      surface: '#F8F9FB',
      inset: '#E6E9EF',
      ink: '#1C2430',
      muted: '#546172',
      line: '#C9D0DB',
      accent: '#C83C60',
      accentEnd: '#A32748',
    },
  },
  {
    id: 'sunset',
    nameTr: 'Gün Batımı',
    nameEn: 'Sunset',
    dark: {
      paper: '#1D151B',
      sidebar: '#140E13',
      surface: '#291E26',
      inset: '#221820',
      ink: '#FCF4F6',
      muted: '#C5B0BA',
      line: '#43323E',
      accent: '#FF856D',
      accentEnd: '#DE7EB8',
    },
    light: {
      paper: '#F4ECEF',
      sidebar: '#EADEE3',
      surface: '#FCF9FA',
      inset: '#EFE4E8',
      ink: '#31212B',
      muted: '#6D5462',
      line: '#D9C7D0',
      accent: '#C44B43',
      accentEnd: '#8E4A82',
    },
  },
  {
    id: 'plum',
    nameTr: 'Erik',
    nameEn: 'Plum',
    dark: {
      paper: '#18141F',
      sidebar: '#110E17',
      surface: '#241E2E',
      inset: '#1D1826',
      ink: '#FAF5FC',
      muted: '#BCB0C6',
      line: '#3B3247',
      accent: '#E86B9A',
      accentEnd: '#A688EB',
    },
    light: {
      paper: '#F3EFF5',
      sidebar: '#E8E1EC',
      surface: '#FCF9FD',
      inset: '#EDE6F1',
      ink: '#2A1F33',
      muted: '#675972',
      line: '#D7CCDE',
      accent: '#B53B6B',
      accentEnd: '#7551B0',
    },
  },
  {
    id: 'obsidian',
    nameTr: 'Obsidyen',
    nameEn: 'Obsidian',
    dark: {
      paper: '#19161B',
      sidebar: '#121014',
      surface: '#252028',
      inset: '#1E1A21',
      ink: '#FAF5F8',
      muted: '#BEB2BA',
      line: '#3C3440',
      accent: '#E2748F',
      accentEnd: '#B394C4',
    },
    light: {
      paper: '#F2EFF2',
      sidebar: '#E7E1E7',
      surface: '#FCF9FC',
      inset: '#ECE6EC',
      ink: '#2D252D',
      muted: '#685B68',
      line: '#D6CBD5',
      accent: '#B54560',
      accentEnd: '#77537A',
    },
  },
  {
    id: 'nebula',
    nameTr: 'Bulutsu',
    nameEn: 'Nebula',
    dark: {
      paper: '#191524',
      sidebar: '#120F1B',
      surface: '#251F35',
      inset: '#1E192B',
      ink: '#F9F5FF',
      muted: '#BEB2D0',
      line: '#3C3352',
      accent: '#DF84B5',
      accentEnd: '#9E8FEF',
    },
    light: {
      paper: '#F2EEF7',
      sidebar: '#E7E0F0',
      surface: '#FCF9FE',
      inset: '#ECE6F4',
      ink: '#2B2138',
      muted: '#665877',
      line: '#D6CAE3',
      accent: '#AD4A7F',
      accentEnd: '#6B50A0',
    },
  },
  {
    id: 'astral',
    nameTr: 'Yıldızsal',
    nameEn: 'Astral',
    dark: {
      paper: '#121A2E',
      sidebar: '#0C1221',
      surface: '#1B2744',
      inset: '#152038',
      ink: '#F4F6FF',
      muted: '#AAB8D6',
      line: '#2E3F63',
      accent: '#8596EE',
      accentEnd: '#63C5D6',
    },
    light: {
      paper: '#EEF1FA',
      sidebar: '#E1E7F5',
      surface: '#FAFBFF',
      inset: '#E8ECF7',
      ink: '#1E2B45',
      muted: '#586785',
      line: '#C8D2E7',
      accent: '#4F5FC0',
      accentEnd: '#26798A',
    },
  },
  {
    id: 'monochrome',
    nameTr: 'Monokrom',
    nameEn: 'Monochrome',
    dark: {
      paper: '#121316',
      sidebar: '#0B0C0E',
      surface: '#1C1E23',
      inset: '#16181C',
      ink: '#F5F6F8',
      muted: '#9EA4B0',
      line: '#2E323A',
      accent: '#E4E7EC',
      accentEnd: '#B8C0CC',
    },
    light: {
      paper: '#F1F2F4',
      sidebar: '#E5E7EB',
      surface: '#FFFFFF',
      inset: '#EAECEF',
      ink: '#14171C',
      muted: '#565D68',
      line: '#CFD4DC',
      accent: '#1F242D',
      accentEnd: '#374151',
    },
  },
  {
    id: 'onyx',
    nameTr: 'Oniks',
    nameEn: 'Onyx',
    dark: {
      paper: '#000000',
      sidebar: '#050506',
      surface: '#111012',
      inset: '#09090B',
      ink: '#F7F4EF',
      muted: '#A8A095',
      line: '#25221E',
      accent: '#D6963E',
      accentEnd: '#B8722B',
    },
    light: {
      paper: '#F3F1ED',
      sidebar: '#E8E4DD',
      surface: '#FCFBF8',
      inset: '#ECE8E1',
      ink: '#221E18',
      muted: '#625A4E',
      line: '#D6CFC4',
      accent: '#9C621F',
      accentEnd: '#7D4914',
    },
  },
  {
    id: 'platinum',
    nameTr: 'Platin',
    nameEn: 'Platinum',
    dark: {
      paper: '#000000',
      sidebar: '#040507',
      surface: '#0F1116',
      inset: '#080A0D',
      ink: '#F2F5FA',
      muted: '#949EAE',
      line: '#222732',
      accent: '#7CA3D1',
      accentEnd: '#577AA6',
    },
    light: {
      paper: '#F1F3F7',
      sidebar: '#E4E8EF',
      surface: '#FAFBFD',
      inset: '#E8ECF2',
      ink: '#171E29',
      muted: '#535F70',
      line: '#CBD2DD',
      accent: '#3B5C85',
      accentEnd: '#2B4669',
    },
  },
  {
    id: 'bordeaux',
    nameTr: 'Bordo',
    nameEn: 'Bordeaux',
    dark: {
      paper: '#171115',
      sidebar: '#100B0E',
      surface: '#23191F',
      inset: '#1C1419',
      ink: '#FAF3F5',
      muted: '#BDA9B0',
      line: '#3B2B33',
      accent: '#D4627B',
      accentEnd: '#A6415E',
    },
    light: {
      paper: '#F4EEF0',
      sidebar: '#EAE0E4',
      surface: '#FCF9FA',
      inset: '#EFE6E9',
      ink: '#2D1D23',
      muted: '#6B545D',
      line: '#D9CBD0',
      accent: '#A63A55',
      accentEnd: '#822841',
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

const DARK_INK = '#09090B';
const LIGHT_INK = '#FFFFFF';
const LIGHT_INK_LUM = 1.0;
const DARK_INK_LUM = hexLuminance(DARK_INK);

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

export function getAccentButtonAppearance(accentHex: string): {bg: string; ink: string} {
  const useDark = hexLuminance(accentHex) >= 0.55 || isNearWhiteAchromatic(accentHex);
  return {
    bg: useDark ? ensureDarkInkSurface(accentHex, 4.5) : ensureWhiteInkSurface(accentHex, 4.5),
    ink: useDark ? DARK_INK : LIGHT_INK,
  };
}

function ensureAccentTextContrast(
  accentHex: string,
  surfaceHex: string,
  insetHex: string,
  isDark: boolean
): string {
  const surfaceLum = hexLuminance(surfaceHex);
  const insetLum = hexLuminance(insetHex);
  let candidate = accentHex;
  const targetHex = isDark ? '#FFFFFF' : '#0B101B';
  for (let step = 0; step <= 8; step += 1) {
    const lum = hexLuminance(candidate);
    if (Math.min(contrastRatio(lum, surfaceLum), contrastRatio(lum, insetLum)) >= 4.6) {
      return candidate;
    }
    candidate = mixHex(accentHex, targetHex, (step + 1) * 0.1);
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

  const palette: Palette = {
    ...basePalette,
    ...(customPaper
      ? {
          paper: customPaper,
          sidebar: mixHex(customPaper, isDark ? '#000000' : '#0B101B', isDark ? 0.28 : 0.06),
        }
      : {}),
    ...(customSurface ? {surface: customSurface} : {}),
    ...(customInk ? {ink: customInk} : {}),
    ...(customLine ? {line: customLine} : {}),
    ...(customAccent ? {accent: customAccent} : {}),
    ...(customAccentEnd ? {accentEnd: customAccentEnd} : customAccent ? {accentEnd: customAccent} : {}),
  };

  const useDarkInkOnLightMono =
    hexLuminance(palette.accent) >= 0.55 || isNearWhiteAchromatic(palette.accent);
  const accentInk = useDarkInkOnLightMono ? DARK_INK : LIGHT_INK;
  const accentSingleInk = useDarkInkOnLightMono ? DARK_INK : LIGHT_INK;
  const accentBtnStart = useDarkInkOnLightMono
    ? ensureDarkInkSurface(palette.accent, 4.5)
    : ensureWhiteInkSurface(palette.accent, 4.5);
  const accentBtnEnd = useDarkInkOnLightMono
    ? ensureDarkInkSurface(palette.accentEnd, 4.5)
    : ensureWhiteInkSurface(palette.accentEnd, 4.5);
  const accentText = ensureAccentTextContrast(palette.accent, palette.surface, palette.inset, isDark);
  const dangerColor = isDark ? '#F87171' : '#DC2626';
  const dangerBtn = ensureWhiteInkSurface(dangerColor, 4.6);
  const dangerInk = LIGHT_INK;
  const sliderThumbBorder = useDarkInkOnLightMono ? DARK_INK : LIGHT_INK;
  const [ar, ag, ab] = hexToRgb(palette.accent);
  const [er, eg, eb] = hexToRgb(palette.accentEnd);
  const softAlpha = isDark ? 0.16 : 0.12;
  const accentSoft = `rgba(${ar}, ${ag}, ${ab}, ${softAlpha})`;
  const accentEndSoft = `rgba(${er}, ${eg}, ${eb}, ${softAlpha})`;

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
    const effectiveUiScale = resolveEffectiveUiScale(
      appearance.uiScale,
      appearance.appAutoUiScale,
      appearance.appAutoScaleMode
    );
    const effectiveCorners =
      appearance.appAutoUiScale && appearance.appAutoScaleCorners
        ? computeDeviceOptimalCornerStyle()
        : appearance.cornerStyle ?? 'balanced';
    root.dataset.uiScale = effectiveUiScale;
    root.dataset.corners = effectiveCorners;
    root.dataset.haptics = appearance.hapticsEnabled === false ? 'off' : 'on';
    root.dataset.touchTooltips = appearance.expTouchTooltips ? 'on' : 'off';
    root.dataset.touchErgonomics = appearance.expMobileTouchErgonomics ? 'on' : 'off';
    root.classList.toggle('reduce-motion', Boolean(appearance.reducedMotion));

    // Developer-Only global overrides + Auto App Scale Fine Adjustment
    const fontScale =
      typeof appearance.devGlobalFontScale === 'number' && Number.isFinite(appearance.devGlobalFontScale)
        ? Math.max(85, Math.min(120, appearance.devGlobalFontScale))
        : 100;
    const autoFinePct =
      appearance.appAutoUiScale &&
      typeof appearance.appAutoScaleFinePct === 'number' &&
      Number.isFinite(appearance.appAutoScaleFinePct)
        ? Math.max(90, Math.min(112, Math.round(appearance.appAutoScaleFinePct)))
        : 100;
    if (fontScale !== 100 || autoFinePct !== 100) {
      const basePx =
        effectiveUiScale === 'compact' ? 14.75 : effectiveUiScale === 'large' ? 17.25 : 16;
      root.style.fontSize = `${((basePx * fontScale * autoFinePct) / 10000).toFixed(2)}px`;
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
      Boolean(
        appearance.videoEditorAutoSizing ||
          (appearance.appAutoUiScale && appearance.appAutoSyncVideoEditor)
      ),
      appearance.appAutoUiScale ? appearance.appAutoScaleMode : undefined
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
