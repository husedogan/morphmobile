// [DL-02, DL-03, DL-06] Batch URL Pattern Generator, Schedule Time Window, and Safe Custom Site Headers

export const MAX_BATCH_URLS = 500;

/**
 * [DL-03] Expands batch URL patterns:
 * - Numeric ranges with optional zero padding: [1-20], [001-020]
 * - Alphabetic single-char ranges: [a-e], [A-D]
 * - Brace lists: {720p,1080p}
 * Hard capped at maxUrls (default 500) to prevent runaway memory/queue floods.
 */
export function expandUrlPattern(template: string, maxUrls = MAX_BATCH_URLS): string[] {
  const trimmed = template.trim();
  if (!trimmed) return [];
  const cap = Math.max(1, Math.min(MAX_BATCH_URLS, maxUrls));

  const expandOne = (pattern: string): string[] => {
    // 1. Numeric range: [001-020] or [1-20]
    const numMatch = /\[(\d+)-(\d+)\]/.exec(pattern);
    if (numMatch) {
      const [full, startStr, endStr] = numMatch;
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);
      const pad = startStr.length > 1 && startStr.startsWith('0') ? startStr.length : 0;
      const step = start <= end ? 1 : -1;
      const results: string[] = [];
      for (let n = start; step > 0 ? n <= end : n >= end; n += step) {
        const token = pad > 0 ? String(n).padStart(pad, '0') : String(n);
        const next = pattern.slice(0, numMatch.index) + token + pattern.slice(numMatch.index + full.length);
        for (const sub of expandOne(next)) {
          results.push(sub);
          if (results.length >= cap) return results;
        }
      }
      return results;
    }

    // 2. Single-letter alphabetic range: [a-z] or [A-Z]
    const alphaMatch = /\[([a-z])-([a-z])\]|\[([A-Z])-([A-Z])\]/.exec(pattern);
    if (alphaMatch) {
      const full = alphaMatch[0];
      const sChar = (alphaMatch[1] || alphaMatch[3]).charCodeAt(0);
      const eChar = (alphaMatch[2] || alphaMatch[4]).charCodeAt(0);
      const step = sChar <= eChar ? 1 : -1;
      const results: string[] = [];
      for (let code = sChar; step > 0 ? code <= eChar : code >= eChar; code += step) {
        const next =
          pattern.slice(0, alphaMatch.index) +
          String.fromCharCode(code) +
          pattern.slice(alphaMatch.index + full.length);
        for (const sub of expandOne(next)) {
          results.push(sub);
          if (results.length >= cap) return results;
        }
      }
      return results;
    }

    // 3. Brace choices: {foo,bar,baz}
    const braceMatch = /\{([^{}]+)\}/.exec(pattern);
    if (braceMatch) {
      const full = braceMatch[0];
      const parts = braceMatch[1]
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const results: string[] = [];
      for (const part of parts) {
        const next =
          pattern.slice(0, braceMatch.index) + part + pattern.slice(braceMatch.index + full.length);
        for (const sub of expandOne(next)) {
          results.push(sub);
          if (results.length >= cap) return results;
        }
      }
      return results;
    }

    return [pattern];
  };

  return expandOne(trimmed).slice(0, cap);
}

/**
 * [DL-02] Evaluates whether `now` falls within an optional HH:MM–HH:MM schedule window.
 * Supports overnight wrap (e.g. 01:00–07:00 or 23:00–06:00).
 * Empty/unset window returns `true` (always allowed).
 */
export function isWithinScheduleWindow(
  startHHMM?: string,
  endHHMM?: string,
  now: Date = new Date()
): boolean {
  const s = (startHHMM || '').trim();
  const e = (endHHMM || '').trim();
  if (!s || !e) return true;
  const parseMinutes = (val: string): number | null => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(val);
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  };
  const startMin = parseMinutes(s);
  const endMin = parseMinutes(e);
  if (startMin === null || endMin === null) return true;
  if (startMin === endMin) return true;

  const curMin = now.getHours() * 60 + now.getMinutes();
  if (startMin < endMin) {
    return curMin >= startMin && curMin < endMin;
  }
  // Overnight wrap (e.g. 23:00 -> 06:00)
  return curMin >= startMin || curMin < endMin;
}

/**
 * [DL-06] Per-domain custom HTTP headers with security filtering.
 * Strips dangerous or privilege-escalating headers (`host`, `cookie`, `authorization`, `proxy-authorization`, `content-length`, `transfer-encoding`).
 */
export interface SiteHeaderRule {
  domain: string;
  headers: Record<string, string>;
}

const FORBIDDEN_CUSTOM_HEADERS = new Set([
  'host',
  'cookie',
  'set-cookie',
  'authorization',
  'proxy-authorization',
  'content-length',
  'transfer-encoding',
  'connection',
]);

export function sanitizeCustomSiteHeaders(raw: Record<string, string>): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw || {})) {
    const key = k.trim();
    const lower = key.toLowerCase();
    if (!key || FORBIDDEN_CUSTOM_HEADERS.has(lower)) continue;
    // Strip CRLF to prevent header injection
    const safeVal = String(v ?? '').replace(/[\r\n]+/g, ' ').trim();
    if (!safeVal) continue;
    clean[key] = safeVal;
  }
  return clean;
}

export function matchSiteHeaders(rules: SiteHeaderRule[], targetUrl: string): Record<string, string> {
  let host = '';
  try {
    host = new URL(targetUrl).hostname.toLowerCase();
  } catch {
    return {};
  }
  const merged: Record<string, string> = {};
  for (const rule of rules) {
    const dom = rule.domain.trim().toLowerCase().replace(/^\*\./, '').replace(/^\./, '');
    if (!dom) continue;
    if (host === dom || host.endsWith(`.${dom}`)) {
      Object.assign(merged, sanitizeCustomSiteHeaders(rule.headers));
    }
  }
  return merged;
}
