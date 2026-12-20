/**
 * EX-01: Low-RAM & 4K export OOM guard.
 * Detects memory-constrained devices before starting heavy FFmpeg WASM / 4K exports
 * and offers a clean 1080p cap recommendation.
 */

export interface ExportMemoryRiskInput {
  width: number;
  height: number;
  durationSec?: number;
  isWasm?: boolean;
  deviceMemoryGb?: number | null;
}

export interface ExportMemoryRiskResult {
  risk: 'none' | 'moderate' | 'high';
  is4k: boolean;
  isLowRam: boolean;
  recommendedMaxHeight?: 1080 | 720;
  messageTr?: string;
  messageEn?: string;
}

export function detectDeviceMemoryGb(): number | null {
  try {
    const nav = globalThis.navigator as (Navigator & {deviceMemory?: number}) | undefined;
    if (nav && typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)) {
      return nav.deviceMemory;
    }
  } catch {
    // Ignore restricted environments
  }
  return null;
}

export function checkExportMemoryRisk(input: ExportMemoryRiskInput): ExportMemoryRiskResult {
  const maxDim = Math.max(Math.abs(input.width || 0), Math.abs(input.height || 0));
  const minDim = Math.min(Math.abs(input.width || 0), Math.abs(input.height || 0));
  const is4k = maxDim >= 3840 || minDim >= 2160;
  const mem = input.deviceMemoryGb === undefined ? detectDeviceMemoryGb() : input.deviceMemoryGb;
  const isLowRam = typeof mem === 'number' && mem <= 4;
  const longVideo = (input.durationSec || 0) >= 180;
  const isWasm = input.isWasm !== false;

  if (is4k && (isLowRam || isWasm)) {
    return {
      risk: 'high',
      is4k,
      isLowRam,
      recommendedMaxHeight: 1080,
      messageTr: isLowRam
        ? `Cihaz belleği düşük (~${mem} GB). 4K dışa aktarma bellek taşmasına (OOM) yol açabilir — 1080p ile devam etmen önerilir.`
        : 'Tarayıcı WASM motorunda 4K dışa aktarma yüksek bellek tüketir — kararlılık için 1080p ile devam etmen önerilir.',
      messageEn: isLowRam
        ? `Device memory is low (~${mem} GB). 4K export may trigger an out-of-memory crash — continuing at 1080p is recommended.`
        : '4K export in browser WASM consumes high memory — continuing at 1080p is recommended for stability.',
    };
  }

  if (isLowRam && maxDim >= 1920 && longVideo && isWasm) {
    return {
      risk: 'moderate',
      is4k: false,
      isLowRam: true,
      recommendedMaxHeight: 720,
      messageTr: `Uzun 1080p video (~${Math.round((input.durationSec || 0) / 60)} dk) düşük bellekte (~${mem} GB) yavaşlayabilir; istersen 720p seçebilirsin.`,
      messageEn: `Long 1080p video (~${Math.round((input.durationSec || 0) / 60)}m) may slow down on low RAM (~${mem} GB); consider 720p.`,
    };
  }

  return {risk: 'none', is4k, isLowRam};
}
