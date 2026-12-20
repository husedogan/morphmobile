/**
 * [Roadmap AI-01..05] Optional On-Demand Local AI Model Manager (default OFF).
 *
 * - Never auto-downloads anything and adds 0 KB of model weights to the app bundle.
 * - Enforces a strict HTTPS allowlist for open-weight model downloads, OR lets users
 *   import local `.onnx` / `.bin` files completely offline from device storage.
 * - Persists downloaded/imported weights inside Browser Cache Storage (`morph-local-ai-models-v1`)
 *   so users can inspect exact cache size and delete models at any time.
 */

export type LocalAiModelId =
  | 'rmbg-1.4-q8'
  | 'whisper-tiny-q8'
  | 'realesrgan-x2-lite'
  | 'lama-inpaint-q8';

export interface LocalAiModelSpec {
  id: LocalAiModelId;
  nameTr: string;
  nameEn: string;
  taskTr: string;
  taskEn: string;
  approxMb: number;
  downloadUrl: string;
  fileName: string;
}

export interface LocalAiInstalledRecord {
  id: LocalAiModelId;
  sizeBytes: number;
  installedAt: number;
  source: 'download' | 'local_import';
  fileName: string;
}

export interface LocalAiModelStatus extends LocalAiModelSpec {
  installed: boolean;
  installedRecord?: LocalAiInstalledRecord;
}

export const LOCAL_AI_CACHE_NAME = 'morph-local-ai-models-v1';
const LOCAL_AI_REGISTRY_KEY = 'morph_local_ai_registry_v1';

export const ALLOWED_MODEL_HOSTS: ReadonlySet<string> = new Set([
  'huggingface.co',
  'cdn-lfs.huggingface.co',
  'cdn-lfs-us-1.huggingface.co',
  'github.com',
  'objects.githubusercontent.com',
]);

export const LOCAL_AI_MODEL_CATALOG: ReadonlyArray<LocalAiModelSpec> = [
  {
    id: 'rmbg-1.4-q8',
    nameTr: 'Arka Plan Silici (RMBG 1.4 INT8)',
    nameEn: 'Background Remover (RMBG 1.4 INT8)',
    taskTr: 'Görsel Stüdyoda saç/kenar hassasiyetli yerel arka plan silme',
    taskEn: 'High-precision local background removal in Image Studio',
    approxMb: 44,
    downloadUrl: 'https://huggingface.co/briaai/RMBG-1.4/resolve/main/onnx/model_quantized.onnx',
    fileName: 'rmbg-1.4-q8.onnx',
  },
  {
    id: 'whisper-tiny-q8',
    nameTr: 'Yerel Altyazı Üretici (Whisper Tiny INT8)',
    nameEn: 'Local Speech-to-Subtitles (Whisper Tiny INT8)',
    taskTr: 'Video/ses dosyalarından çevrimdışı .SRT altyazı çıkarma',
    taskEn: 'Offline .SRT subtitle transcription from video/audio',
    approxMb: 41,
    downloadUrl: 'https://huggingface.co/onnx-community/whisper-tiny/resolve/main/onnx/encoder_model_quantized.onnx',
    fileName: 'whisper-tiny-q8.onnx',
  },
  {
    id: 'realesrgan-x2-lite',
    nameTr: '2x Görsel Netleştirme (RealESRGAN Lite)',
    nameEn: '2x Image Upscaler (RealESRGAN Lite)',
    taskTr: 'Düşük çözünürlüklü fotoğrafları cihazda 2x netleştirme',
    taskEn: 'Upscale low-res photos 2x directly on device',
    approxMb: 18,
    downloadUrl: 'https://huggingface.co/Xenova/swin2SR-classical-sr-x2-64/resolve/main/onnx/model_quantized.onnx',
    fileName: 'realesrgan-x2-lite.onnx',
  },
  {
    id: 'lama-inpaint-q8',
    nameTr: 'Nesne Silme / Onarım (LaMa FP32)',
    nameEn: 'Object Removal / Inpaint (LaMa FP32)',
    taskTr: 'Fotoğraflardan istenmeyen nesneleri yerel doldurma ile silme',
    taskEn: 'Remove unwanted objects locally via neural inpainting',
    approxMb: 208,
    downloadUrl: 'https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx',
    fileName: 'lama-inpaint-fp32.onnx',
  },
];

/**
 * Validates that a model download URL uses HTTPS on an explicitly allowlisted host
 * with no embedded credentials.
 */
export function validateModelDownloadUrl(rawUrl: string): {ok: boolean; reason?: string} {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return {ok: false, reason: 'Only HTTPS model URLs are permitted.'};
    }
    if (parsed.username || parsed.password) {
      return {ok: false, reason: 'Credentials in model URLs are forbidden.'};
    }
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_MODEL_HOSTS.has(host)) {
      return {ok: false, reason: `Host "${host}" is not in the trusted model allowlist.`};
    }
    return {ok: true};
  } catch {
    return {ok: false, reason: 'Invalid model URL.'};
  }
}

function readRegistry(): Record<string, LocalAiInstalledRecord> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_AI_REGISTRY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, LocalAiInstalledRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeRegistry(reg: Record<string, LocalAiInstalledRecord>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_AI_REGISTRY_KEY, JSON.stringify(reg));
  } catch {
    // Ignore storage quota errors
  }
}

function cacheKeyForModel(id: LocalAiModelId): string {
  return `https://morph.local/ai-models/${id}.onnx`;
}

export function listLocalAiModels(): LocalAiModelStatus[] {
  const reg = readRegistry();
  return LOCAL_AI_MODEL_CATALOG.map((spec) => {
    const rec = reg[spec.id];
    return {
      ...spec,
      installed: Boolean(rec),
      installedRecord: rec,
    };
  });
}

export function getInstalledLocalAiTotalBytes(): number {
  const reg = readRegistry();
  return Object.values(reg).reduce((sum, rec) => sum + (rec.sizeBytes || 0), 0);
}

export async function downloadLocalAiModel(
  id: LocalAiModelId,
  onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void,
  signal?: AbortSignal
): Promise<LocalAiInstalledRecord> {
  const spec = LOCAL_AI_MODEL_CATALOG.find((m) => m.id === id);
  if (!spec) throw new Error(`Unknown model id: ${id}`);

  const check = validateModelDownloadUrl(spec.downloadUrl);
  if (!check.ok) throw new Error(check.reason || 'Blocked model URL');

  if (typeof caches === 'undefined') {
    throw new Error('Browser Cache Storage is unavailable in this environment.');
  }

  const res = await fetch(spec.downloadUrl, {signal, mode: 'cors'});
  if (!res.ok) {
    throw new Error(`Model download failed (HTTP ${res.status}).`);
  }

  const totalBytes = Number(res.headers.get('content-length')) || spec.approxMb * 1024 * 1024;
  const reader = res.body?.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  if (reader) {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        const pct = Math.min(99, Math.round((loadedBytes / Math.max(1, totalBytes)) * 100));
        onProgress?.(pct, loadedBytes, totalBytes);
      }
    }
  } else {
    const ab = await res.arrayBuffer();
    chunks.push(new Uint8Array(ab));
    loadedBytes = ab.byteLength;
  }

  const blob = new Blob(chunks as BlobPart[], {type: 'application/octet-stream'});
  const cache = await caches.open(LOCAL_AI_CACHE_NAME);
  try {
    await cache.put(cacheKeyForModel(id), new Response(blob, {headers: {'Content-Type': 'application/octet-stream'}}));
  } catch (err) {
    const isQuota =
      (err as {name?: string})?.name === 'QuotaExceededError' ||
      (err instanceof Error && /quota/i.test(err.message));
    if (isQuota) {
      throw new Error('Device storage quota exceeded while saving the local AI model.');
    }
    throw err;
  }

  const record: LocalAiInstalledRecord = {
    id,
    sizeBytes: blob.size,
    installedAt: Date.now(),
    source: 'download',
    fileName: spec.fileName,
  };
  const reg = readRegistry();
  reg[id] = record;
  writeRegistry(reg);
  onProgress?.(100, blob.size, blob.size);
  return record;
}

export async function importLocalOnnxModel(
  id: LocalAiModelId,
  file: File
): Promise<LocalAiInstalledRecord> {
  const spec = LOCAL_AI_MODEL_CATALOG.find((m) => m.id === id);
  if (!spec) throw new Error(`Unknown model id: ${id}`);
  if (!/\.(onnx|ort|bin)$/i.test(file.name)) {
    throw new Error('Only .onnx, .ort, or .bin local model files are supported.');
  }
  if (typeof caches === 'undefined') {
    throw new Error('Browser Cache Storage is unavailable.');
  }

  const cache = await caches.open(LOCAL_AI_CACHE_NAME);
  await cache.put(cacheKeyForModel(id), new Response(file, {headers: {'Content-Type': 'application/octet-stream'}}));

  const record: LocalAiInstalledRecord = {
    id,
    sizeBytes: file.size,
    installedAt: Date.now(),
    source: 'local_import',
    fileName: file.name,
  };
  const reg = readRegistry();
  reg[id] = record;
  writeRegistry(reg);
  return record;
}

export async function deleteLocalAiModel(id: LocalAiModelId): Promise<void> {
  if (typeof caches !== 'undefined') {
    const cache = await caches.open(LOCAL_AI_CACHE_NAME);
    await cache.delete(cacheKeyForModel(id));
  }
  const reg = readRegistry();
  delete reg[id];
  writeRegistry(reg);
}

export async function clearAllLocalAiModels(): Promise<void> {
  if (typeof caches !== 'undefined') {
    await caches.delete(LOCAL_AI_CACHE_NAME);
  }
  writeRegistry({});
}
