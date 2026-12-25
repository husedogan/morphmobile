/**
 * Lazy-loaded WebAssembly bridge for Morph's native Rust PDF editing core.
 *
 * Assets live under `public/pdf-core/` (`morph_pdf_core.js` + `morph_pdf_core_bg.wasm`)
 * and load on-demand only when Direct PDF Edit runs (zero initial bundle / preload cost,
 * 100% offline in Android WebView APK & Web/PWA).
 */

export interface MorphPdfCoreTextBlock {
  index: number;
  text: string;
  editorText: string;
  /** PDF user-space bounding box [x0, y0, x1, y1] (bottom-left origin). */
  rect: [number, number, number, number];
  baseFont: string;
  size: number;
  bold: boolean;
  italic: boolean;
  /** Fill RGB in 0..1 */
  color: [number, number, number];
  invisible: boolean;
  clips: boolean;
}

export interface MorphPdfCorePageExtract {
  pageW: number;
  pageH: number;
  blocks: MorphPdfCoreTextBlock[];
}

export interface MorphPdfCoreEditInput {
  id: string;
  /** 0-based page index */
  pageIndex: number;
  blockIndex?: number;
  /** PDF user-space rect [x0, y0, x1, y1] (bottom-left origin) */
  rect?: [number, number, number, number];
  originalText?: string;
  newText: string;
  clearOnly?: boolean;
  fontSize?: number;
  bold?: boolean;
  color?: [number, number, number];
}

export interface MorphPdfCoreApplyReport {
  bytes: Uint8Array;
  appliedCount: number;
  appliedIds: string[];
  skippedIds: string[];
}

interface RawMorphPdfCoreModule {
  default: (moduleOrPath?: string | URL | Response | BufferSource | WebAssembly.Module) => Promise<unknown>;
  morph_pdf_extract_blocks: (pdfBytes: Uint8Array, pageIndex: number) => string;
  morph_pdf_apply_edits_report: (
    pdfBytes: Uint8Array,
    editsJson: string,
  ) => {bytes: Uint8Array; metaJson: string};
}

let wasmLoadPromise: Promise<RawMorphPdfCoreModule | null> | null = null;

function resolveBaseUrl(): string {
  try {
    const base = (import.meta as {env?: {BASE_URL?: string}}).env?.BASE_URL;
    if (base && typeof base === 'string') {
      return base.endsWith('/') ? base : `${base}/`;
    }
  } catch {
    // ignore
  }
  return '/';
}

async function loadMorphPdfCore(): Promise<RawMorphPdfCoreModule | null> {
  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined') {
    return null;
  }
  if (!wasmLoadPromise) {
    wasmLoadPromise = (async () => {
      try {
        const base = resolveBaseUrl();
        const jsUrl = `${base}pdf-core/morph_pdf_core.js`;
        const wasmUrl = `${base}pdf-core/morph_pdf_core_bg.wasm`;
        const mod = (await import(/* @vite-ignore */ jsUrl)) as RawMorphPdfCoreModule;
        if (!mod || typeof mod.default !== 'function') return null;
        // Fetch raw ArrayBuffer so Android Capacitor WebView MIME quirks never break instantiateStreaming
        const resp = await fetch(wasmUrl);
        if (!resp.ok) return null;
        const wasmBytes = await resp.arrayBuffer();
        await mod.default({module_or_path: wasmBytes});
        return mod;
      } catch (err) {
        if (import.meta.env?.DEV) {
          console.warn('[morphPdfCore] Failed to load PDF core WASM module:', err);
        }
        return null;
      }
    })();
  }
  return wasmLoadPromise;
}

export async function isMorphPdfCoreAvailable(): Promise<boolean> {
  const mod = await loadMorphPdfCore();
  return mod !== null;
}

export async function extractMorphPdfCoreBlocks(
  pdfBytes: Uint8Array,
  pageNumber1Based: number,
): Promise<MorphPdfCorePageExtract | null> {
  const mod = await loadMorphPdfCore();
  if (!mod) return null;
  try {
    const raw = mod.morph_pdf_extract_blocks(pdfBytes, Math.max(0, pageNumber1Based - 1));
    const parsed = JSON.parse(raw) as MorphPdfCorePageExtract;
    if (!parsed || !Array.isArray(parsed.blocks)) return null;
    return parsed;
  } catch (err) {
    if (import.meta.env?.DEV) {
      console.warn('[morphPdfCore] extractMorphPdfCoreBlocks failed:', err);
    }
    return null;
  }
}

export async function applyMorphPdfCoreEdits(
  pdfBytes: Uint8Array,
  edits: MorphPdfCoreEditInput[],
): Promise<MorphPdfCoreApplyReport | null> {
  if (!edits.length) return null;
  const mod = await loadMorphPdfCore();
  if (!mod) return null;
  try {
    const raw = mod.morph_pdf_apply_edits_report(pdfBytes, JSON.stringify(edits));
    const meta = JSON.parse(raw.metaJson) as {
      appliedCount: number;
      appliedIds: string[];
      skippedIds: string[];
    };
    return {
      bytes: raw.bytes instanceof Uint8Array ? raw.bytes : new Uint8Array(raw.bytes),
      appliedCount: meta.appliedCount ?? 0,
      appliedIds: Array.isArray(meta.appliedIds) ? meta.appliedIds : [],
      skippedIds: Array.isArray(meta.skippedIds) ? meta.skippedIds : [],
    };
  } catch (err) {
    if (import.meta.env?.DEV) {
      console.warn('[morphPdfCore] applyMorphPdfCoreEdits failed:', err);
    }
    return null;
  }
}

/** Converts `#rrggbb` hex string to `[r, g, b]` in `0..1`. */
export function hexToUnitRgb(hex?: string): [number, number, number] | undefined {
  if (!hex || typeof hex !== 'string') return undefined;
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return undefined;
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}
