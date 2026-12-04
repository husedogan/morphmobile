/**
 * Caption / title fonts for the NLE text tool.
 *
 * These families are BUNDLED in the APK (`public/fonts/*.woff2`, declared in `src/fonts.css`).
 * They used to be requested from Google Fonts, which is unreachable inside the Capacitor
 * WebView: every caption silently fell back to the Android default (Roboto), which is what
 * made subtitles look cheap and unreadable.
 *
 * Both the DOM preview and the canvas/FFmpeg export resolve fonts through this module, so the
 * preview is WYSIWYG with the exported video.
 */

export interface CaptionFontOption {
  /** CSS font-family stack persisted on the text clip. */
  id: string;
  /** Human label shown in the inspector picker. */
  label: string;
  /** Weight used by the DOM preview AND the canvas export (must match). */
  weight: number;
  /** Extra tracking in em. 0 / undefined keeps the font's natural spacing. */
  tracking?: number;
  /** Condensed display faces only look right in caps. */
  uppercase?: boolean;
}

export const CAPTION_FONTS: CaptionFontOption[] = [
  {
    id: "'Plus Jakarta Sans', system-ui, sans-serif",
    label: 'Plus Jakarta',
    weight: 800,
  },
  {
    id: "'Inter', system-ui, sans-serif",
    label: 'Inter',
    weight: 800,
  },
  {
    id: "'Bebas Neue', 'Plus Jakarta Sans', sans-serif",
    label: 'Bebas (afiş)',
    weight: 400,
    tracking: 0.015,
    uppercase: true,
  },
  {
    id: "'Playfair Display', Georgia, serif",
    label: 'Playfair (serif)',
    weight: 800,
  },
  {
    id: 'Georgia, "Times New Roman", serif',
    label: 'Georgia (serif)',
    weight: 700,
  },
  {
    id: "'JetBrains Mono', ui-monospace, monospace",
    label: 'Mono',
    weight: 500,
  },
];

const DEFAULT_FONT = CAPTION_FONTS[0];

/** Legacy values stored by older projects before the fonts were bundled. */
function mapLegacyFamily(family: string): CaptionFontOption | null {
  const f = family.toLowerCase();
  if (f.includes('plus jakarta')) return CAPTION_FONTS[0];
  if (f.includes('inter')) return CAPTION_FONTS[1];
  if (f.includes('bebas') || f.includes('impact')) return CAPTION_FONTS[2];
  if (f.includes('playfair')) return CAPTION_FONTS[3];
  if (f.includes('georgia') || f.includes('serif')) return CAPTION_FONTS[4];
  if (f.includes('mono')) return CAPTION_FONTS[5];
  return null;
}

/** Resolve a stored `fontFamily` to a bundled font (keeps the project's intent when possible). */
export function resolveCaptionFont(family?: string | null): CaptionFontOption {
  if (!family) return DEFAULT_FONT;
  const exact = CAPTION_FONTS.find((f) => f.id === family);
  if (exact) return exact;
  return mapLegacyFamily(family) ?? DEFAULT_FONT;
}

/** Text transform to apply for the resolved font (condensed display faces are all-caps). */
export function captionTextTransform(font: CaptionFontOption): 'uppercase' | 'none' {
  return font.uppercase ? 'uppercase' : 'none';
}

/**
 * Warm the bundled caption faces up so the FIRST canvas export already renders them.
 * `document.fonts.load` is a no-op in browsers without the Font Loading API.
 */
export function preloadCaptionFonts(): void {
  const api = (document as Document & {fonts?: FontFaceSet}).fonts;
  if (!api || typeof api.load !== 'function') return;
  for (const font of CAPTION_FONTS) {
    const primary = font.id.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
    void api.load(`${font.weight} 32px "${primary}"`).catch(() => {});
  }
}
