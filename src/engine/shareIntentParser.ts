/**
 * DL-08: Multi-URL extraction helper for Android ACTION_SEND / ACTION_SEND_MULTIPLE
 * and clipboard multi-link paste. Rejects non-http(s) schemes (javascript:, file:, data:).
 */

const HTTP_URL_REGEX = /https?:\/\/[^\s<>'"`{}\\|^\[\]]+/gi;
const TRAILING_PUNCT_REGEX = /[),.;:!?'"\]}]+$/;

export function sanitizeSharedUrl(raw: string): string | null {
  const trimmed = String(raw || '')
    .trim()
    .replace(TRAILING_PUNCT_REGEX, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function extractSharedUrls(input: string | string[] | null | undefined): string[] {
  if (!input) return [];
  const chunks = Array.isArray(input) ? input : [input];
  const seen = new Set<string>();
  const out: string[] = [];

  for (const chunk of chunks) {
    if (typeof chunk !== 'string' || !chunk.trim()) continue;
    const matches = chunk.match(HTTP_URL_REGEX) || [];
    for (const m of matches) {
      const clean = sanitizeSharedUrl(m);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
  }
  return out;
}
