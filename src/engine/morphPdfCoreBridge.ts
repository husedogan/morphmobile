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

export const MORPH_PDF_CORE_REV = '1';
export const MORPH_PDF_CORE_CACHE_NAME = 'morph-pdf-core-cache';
const LOAD_RETRY_COOLDOWN_MS = 10_000;

let wasmLoadPromise: Promise<RawMorphPdfCoreModule | null> | null = null;
let lastLoadFailAt = 0;
let onlineListenerBound = false;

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

function getCoreAssetUrls(): {jsUrl: string; wasmUrl: string} {
  const base = resolveBaseUrl();
  return {
    jsUrl: `${base}pdf-core/morph_pdf_core.js?v=${MORPH_PDF_CORE_REV}`,
    wasmUrl: `${base}pdf-core/morph_pdf_core_bg.wasm?v=${MORPH_PDF_CORE_REV}`,
  };
}

function ensureOnlineResetListener(): void {
  if (onlineListenerBound || typeof window === 'undefined') return;
  onlineListenerBound = true;
  try {
    window.addEventListener('online', () => {
      lastLoadFailAt = 0;
    });
  } catch {
    // ignore
  }
}

async function loadMorphPdfCore(): Promise<RawMorphPdfCoreModule | null> {
  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined') {
    return null;
  }
  ensureOnlineResetListener();
  if (!wasmLoadPromise) {
    if (lastLoadFailAt > 0 && Date.now() - lastLoadFailAt < LOAD_RETRY_COOLDOWN_MS) {
      return null;
    }
    let loadAttempt: Promise<RawMorphPdfCoreModule | null> | null = null;
    loadAttempt = (async () => {
      try {
        const {jsUrl, wasmUrl} = getCoreAssetUrls();
        const mod = (await import(/* @vite-ignore */ jsUrl)) as RawMorphPdfCoreModule;
        if (!mod || typeof mod.default !== 'function') {
          lastLoadFailAt = Date.now();
          if (wasmLoadPromise === loadAttempt) wasmLoadPromise = null;
          return null;
        }
        // Fetch raw ArrayBuffer so Android Capacitor WebView MIME quirks never break instantiateStreaming
        const resp = await fetch(wasmUrl);
        if (!resp.ok) {
          lastLoadFailAt = Date.now();
          if (wasmLoadPromise === loadAttempt) wasmLoadPromise = null;
          return null;
        }
        const wasmBytes = await resp.arrayBuffer();
        await mod.default({module_or_path: wasmBytes});
        lastLoadFailAt = 0;
        return mod;
      } catch (err) {
        lastLoadFailAt = Date.now();
        if (wasmLoadPromise === loadAttempt) wasmLoadPromise = null;
        if (import.meta.env?.DEV) {
          console.warn('[morphPdfCore] Failed to load PDF core WASM module:', err);
        }
        return null;
      }
    })();
    wasmLoadPromise = loadAttempt;
  }
  return wasmLoadPromise;
}

export interface MorphPdfCoreOfflineStatus {
  supported: boolean;
  bundled: boolean;
  cached: boolean;
  bytes: number;
}

async function measureResponseBytes(resp: Response | undefined): Promise<number> {
  if (!resp) return 0;
  const cl = Number(resp.headers.get('content-length') || 0);
  if (Number.isFinite(cl) && cl > 0) return cl;
  try {
    const blob = await resp.clone().blob();
    return blob.size || 0;
  } catch {
    return 0;
  }
}

/**
 * Inspects whether Morph's offline PDF core assets are bundled (native APK)
 * or currently cached in CacheStorage (Web/PWA).
 */
export async function getMorphPdfCoreOfflineStatus(isNative = false): Promise<MorphPdfCoreOfflineStatus> {
  if (isNative) {
    return {supported: true, bundled: true, cached: true, bytes: 7_550_000};
  }
  if (typeof window === 'undefined' || typeof caches === 'undefined') {
    return {supported: false, bundled: false, cached: false, bytes: 0};
  }
  try {
    const cache = await caches.open(MORPH_PDF_CORE_CACHE_NAME);
    const {jsUrl, wasmUrl} = getCoreAssetUrls();
    const [jsHit, wasmHit] = await Promise.all([
      cache.match(jsUrl),
      cache.match(wasmUrl),
    ]);
    const cached = Boolean(jsHit && wasmHit);
    const bytes = cached
      ? (await measureResponseBytes(jsHit)) + (await measureResponseBytes(wasmHit))
      : 0;
    return {supported: true, bundled: false, cached, bytes};
  } catch {
    return {supported: false, bundled: false, cached: false, bytes: 0};
  }
}

/**
 * Opt-in offline download of Morph's PDF editing core (~7.5 MB) into CacheStorage for Web/PWA users.
 */
export async function downloadMorphPdfCoreOffline(): Promise<{ok: boolean; bytes: number}> {
  if (typeof window === 'undefined' || typeof caches === 'undefined') {
    return {ok: false, bytes: 0};
  }
  try {
    const {jsUrl, wasmUrl} = getCoreAssetUrls();
    const [jsResp, wasmResp] = await Promise.all([
      fetch(jsUrl, {cache: 'no-cache'}),
      fetch(wasmUrl, {cache: 'no-cache'}),
    ]);
    if (!jsResp.ok || !wasmResp.ok) {
      return {ok: false, bytes: 0};
    }
    const [jsBytes, wasmBytes] = await Promise.all([
      measureResponseBytes(jsResp),
      measureResponseBytes(wasmResp),
    ]);
    const cache = await caches.open(MORPH_PDF_CORE_CACHE_NAME);
    // Prune older revisions in this cache bucket
    const existingKeys = await cache.keys();
    await Promise.all(
      existingKeys
        .filter((req) => !req.url.endsWith(jsUrl) && !req.url.endsWith(wasmUrl))
        .map((req) => cache.delete(req)),
    );
    await Promise.all([cache.put(jsUrl, jsResp), cache.put(wasmUrl, wasmResp)]);
    lastLoadFailAt = 0;
    return {ok: true, bytes: jsBytes + wasmBytes};
  } catch {
    return {ok: false, bytes: 0};
  }
}

/**
 * Deletes the opt-in offline PDF editing core cache (~7.5 MB) from CacheStorage on Web/PWA.
 */
export async function deleteMorphPdfCoreOffline(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof caches === 'undefined') {
    return false;
  }
  try {
    return await caches.delete(MORPH_PDF_CORE_CACHE_NAME);
  } catch {
    return false;
  }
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
