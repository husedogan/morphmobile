export type DebridProviderId = 'realdebrid' | 'alldebrid';

export interface DebridConfig {
  provider: DebridProviderId;
  apiKey: string;
}

export interface DebridAccountStatus {
  ok: boolean;
  provider: DebridProviderId;
  username?: string;
  isPremium?: boolean;
  expiresAt?: string;
  error?: string;
}

export interface ResolvePlatformMediaOptions {
  enableExtraCloudResolvers?: boolean;
  debrid?: DebridConfig;
  cookie?: string;
}

export interface ResolvedMediaTarget {
  url: string;
  audioUrl?: string;
  suggestedName?: string;
  headers?: Record<string, string>;
  expectedBytes?: number;
  durationSec?: number;
  frameUrl?: string;
  isCloudflareBlocked?: boolean;
  isBotBlocked?: boolean;
  debridError?: string;
}

export interface HttpJsonFetcher {
  fetchText(
    url: string,
    headers?: Record<string, string>
  ): Promise<{
    status: number;
    text: string;
    finalUrl: string;
    contentType: string;
    headers?: Record<string, string>;
  }>;
  postJson?(
    url: string,
    body: unknown,
    headers?: Record<string, string>
  ): Promise<{status: number; text: string; headers?: Record<string, string>}>;
  postForm?(
    url: string,
    fields: Record<string, string>,
    headers?: Record<string, string>
  ): Promise<{status: number; text: string; finalUrl?: string; headers?: Record<string, string>}>;
}

declare const __MORPH_VERSION__: string | undefined;

const MORPH_AGENT_VERSION =
  typeof __MORPH_VERSION__ === 'string' && __MORPH_VERSION__.trim().length > 0
    ? __MORPH_VERSION__
    : '1.4.9-beta.12';

export const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

export function sanitizeSuggestedBase(raw: string, fallback = 'morph-media'): string {
  const cleaned = raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .trim()
    .slice(0, 64)
    .replace(/\s+/g, '-');
  return cleaned || fallback;
}

export function sanitizeSuggestedFilename(raw: string, fallback = 'morph-file'): string {
  const trimmed = raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .trim();
  if (!trimmed) return fallback;
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < trimmed.length - 1 && trimmed.length - dotIdx <= 12) {
    const ext = trimmed.slice(dotIdx).replace(/[^A-Za-z0-9.]/g, '');
    const base = trimmed.slice(0, dotIdx).slice(0, 88).trim().replace(/\s+/g, '-');
    return `${base || fallback}${ext}`;
  }
  return trimmed.slice(0, 96).replace(/\s+/g, '-') || fallback;
}

export function rewriteCloudDirectUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');

    // Google Drive: /file/d/<ID>/view or /open?id=<ID> -> direct download
    if (host === 'drive.google.com') {
      const fileMatch = u.pathname.match(/\/file\/d\/([^/]+)/);
      const id = fileMatch?.[1] || u.searchParams.get('id');
      if (id) {
        return `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(id)}`;
      }
    }

    // Dropbox share link -> direct binary stream
    if (host === 'dropbox.com' || host.endsWith('.dropbox.com')) {
      u.searchParams.set('dl', '1');
      return u.toString();
    }

    // GitHub file page -> raw.githubusercontent.com
    if (host === 'github.com') {
      const blobMatch = u.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
      if (blobMatch) {
        return `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}`;
      }
    }
  } catch {
    // Keep original URL
  }
  return rawUrl;
}

export function extractYouTubeId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase().replace(/^(?:www|m|music)\./, '');
    let candidate: string | null = null;
    if (host === 'youtu.be') {
      candidate = u.pathname.slice(1).split('/')[0] || null;
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.searchParams.get('v')) {
        candidate = u.searchParams.get('v');
      } else {
        const m = u.pathname.match(/\/(?:shorts|embed|live|v)\/([^/?#]+)/);
        if (m?.[1]) candidate = m[1];
      }
    }
    if (candidate && /^[A-Za-z0-9_-]{6,20}$/.test(candidate)) {
      return candidate;
    }
  } catch {
    return null;
  }
  return null;
}

export function isTikTokUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    return host === 'tiktok.com' || host.endsWith('.tiktok.com');
  } catch {
    return false;
  }
}

export function extractTwitterStatusPath(rawUrl: string): {user: string; id: string} | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase().replace(/^(?:www|mobile)\./, '');
    if (host !== 'x.com' && host !== 'twitter.com' && host !== 'fxtwitter.com' && host !== 'vxtwitter.com') {
      return null;
    }
    const m = u.pathname.match(/^\/([^/]+)\/status(?:es)?\/(\d+)/i);
    if (m?.[1] && m?.[2]) {
      return {user: m[1] === 'i' ? 'Twitter' : m[1], id: m[2]};
    }
  } catch {
    return null;
  }
  return null;
}

export function isRedditUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    return (
      host === 'reddit.com' ||
      host.endsWith('.reddit.com') ||
      host === 'redd.it' ||
      host === 'v.redd.it'
    );
  } catch {
    return false;
  }
}

export function isInstagramUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^(?:www|m)\./, '');
    return host === 'instagram.com' || host === 'instagr.am' || host.endsWith('.instagram.com');
  } catch {
    return false;
  }
}

export function isSocialPlatformUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^(?:www|m|mobile|music)\./, '');
    return (
      host === 'youtube.com' ||
      host === 'youtu.be' ||
      host === 'youtube-nocookie.com' ||
      host === 'instagram.com' ||
      host === 'instagr.am' ||
      host.endsWith('.instagram.com') ||
      host === 'tiktok.com' ||
      host.endsWith('.tiktok.com') ||
      host === 'x.com' ||
      host === 'twitter.com' ||
      host === 'fxtwitter.com' ||
      host === 'vxtwitter.com' ||
      host === 'reddit.com' ||
      host.endsWith('.reddit.com') ||
      host === 'redd.it' ||
      host === 'facebook.com' ||
      host === 'fb.watch' ||
      host === 'spotify.com' ||
      host === 'open.spotify.com' ||
      host === 'soundcloud.com' ||
      host.endsWith('.soundcloud.com') ||
      host === 'pinterest.com' ||
      host.includes('.pinterest.') ||
      host.startsWith('pinterest.') ||
      host === 'pin.it' ||
      host === 'vimeo.com' ||
      host === 'player.vimeo.com' ||
      host === 'twitch.tv' ||
      host === 'clips.twitch.tv' ||
      host === 'dailymotion.com' ||
      host === 'dai.ly' ||
      host === 'bsky.app'
    );
  } catch {
    return false;
  }
}

let cachedSoundCloudClientId = '';
let cachedSoundCloudClientIdTs = 0;

export function extractInstagramShortcode(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (!isInstagramUrl(rawUrl)) return null;
    // Matches /reel/CODE, /reels/CODE, /p/CODE, /tv/CODE, or /username/reel/CODE
    const m = u.pathname.match(/\/(?:[^/]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]{5,32})/i);
    if (m?.[1] && m[1].toLowerCase() !== 'embed') return m[1];
    return null;
  } catch {
    return null;
  }
}

function isLikelyHtmlEmbed(candidateUrl: string): boolean {
  try {
    const u = new URL(candidateUrl);
    const p = u.pathname.toLowerCase();
    const h = u.hostname.toLowerCase();
    if (p.includes('/embed/') || p.endsWith('/embed')) return true;
    if (h.includes('youtube.com') && (p === '/watch' || p.startsWith('/shorts/'))) return true;
    if (h === 'player.vimeo.com' && p.startsWith('/video/')) return true;
    if (/\.(?:html|htm|php|aspx)$/i.test(p)) return true;
  } catch {
    return true;
  }
  return false;
}

export function extractMetaTag(html: string, names: string[]): string | null {
  for (const key of names) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      'i'
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      'i'
    );
    const m = html.match(re1) || html.match(re2);
    if (m?.[1]) {
      return m[1]
        .replace(/&amp;/g, '&')
        .replace(/&#x2F;/gi, '/')
        .replace(/&#38;/g, '&');
    }
  }
  return null;
}

function extractJsonLdMedia(html: string, mode: string): string | null {
  const scriptRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (queue.length > 0) {
        const cur = queue.shift();
        if (!cur || typeof cur !== 'object') continue;
        const obj = cur as Record<string, unknown>;
        if (mode === 'thumbnail') {
          const thumb = obj.thumbnailUrl;
          if (typeof thumb === 'string' && /^https?:\/\//i.test(thumb)) return thumb;
          if (Array.isArray(thumb) && typeof thumb[0] === 'string') return thumb[0];
        } else {
          const contentUrl = obj.contentUrl;
          if (typeof contentUrl === 'string' && /^https?:\/\//i.test(contentUrl) && !isLikelyHtmlEmbed(contentUrl)) {
            return contentUrl;
          }
        }
        for (const val of Object.values(obj)) {
          if (val && typeof val === 'object') queue.push(val);
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return null;
}

export function resolveMediaFromHtml(html: string, mode: string, baseUrl: string): string | null {
  const candidates: Array<string | null> = [];

  if (mode === 'thumbnail') {
    candidates.push(
      extractMetaTag(html, ['og:image:secure_url', 'og:image', 'twitter:image:src', 'twitter:image']),
      extractJsonLdMedia(html, 'thumbnail')
    );
  } else if (mode === 'audio') {
    candidates.push(extractMetaTag(html, ['og:audio:secure_url', 'og:audio']));
    const audioMatch = html.match(/<(?:audio|source)[^>]+src=["']([^"']+)["']/i);
    if (audioMatch?.[1]) candidates.push(audioMatch[1].replace(/&amp;/g, '&'));
    candidates.push(
      extractJsonLdMedia(html, 'video'),
      extractMetaTag(html, ['og:video:secure_url', 'og:video:url', 'og:video', 'twitter:player:stream'])
    );
  } else {
    candidates.push(
      extractJsonLdMedia(html, 'video'),
      extractMetaTag(html, ['og:video:secure_url', 'og:video:url', 'og:video', 'twitter:player:stream'])
    );
    const vidMatch = html.match(/<(?:video|source)[^>]+src=["']([^"']+)["']/i);
    if (vidMatch?.[1]) candidates.push(vidMatch[1].replace(/&amp;/g, '&'));
  }

  // Google Drive virus-scan / large-file confirmation form fallback
  if (/drive\.google\.com|drive\.usercontent\.google\.com/i.test(baseUrl) && /id=["']download-form["']/i.test(html)) {
    const formMatch = html.match(/<form[^>]+id=["']download-form["'][^>]+action=["']([^"']+)["'][^>]*>([\s\S]*?)<\/form>/i);
    if (formMatch?.[1]) {
      try {
        const targetAction = new URL(formMatch[1].replace(/&amp;/g, '&'), baseUrl);
        const inputRe = /<input[^>]+name=["']([^"']+)["'][^>]+value=["']([^"']*)["'][^>]*>/gi;
        let inp: RegExpExecArray | null;
        while ((inp = inputRe.exec(formMatch[2])) !== null) {
          targetAction.searchParams.set(inp[1], inp[2]);
        }
        return targetAction.toString();
      } catch {
        // Ignore malformed drive form
      }
    }
  }

  const isPlaceholderAsset = (u: string): boolean => {
    const lower = u.toLowerCase();
    return (
      lower.includes('static.cdninstagram.com/rsrc.php') ||
      lower.includes('instagram.com/static/') ||
      lower.includes('/rsrc.php/') ||
      lower.includes('abs.twimg.com/rweb/') ||
      lower.endsWith('favicon.ico')
    );
  };

  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const resolved = new URL(raw, baseUrl).toString();
      if (isPlaceholderAsset(resolved)) continue;
      if (mode !== 'thumbnail' && isLikelyHtmlEmbed(resolved)) continue;
      return resolved;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function looksLikeCloudflareChallenge(html: string): boolean {
  if (!html) return false;
  return /cf-browser-verification|challenge-platform|just a moment\.\.\.|__cf_chl_/i.test(html.slice(0, 12000));
}

export function extractEmbeddedIframeUrls(html: string, baseUrl: string): string[] {
  const out = new Set<string>();
  const skipRe =
    /(?:googlesyndication|doubleclick|google-analytics|googletagmanager|facebook\.com\/plugins|platform\.twitter|disqus\.com|recaptcha|hcaptcha|turnstile|ads\.|adservice\.)/i;
  const addUrl = (raw: string) => {
    const clean = raw.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&').trim();
    if (!clean || clean.startsWith('about:') || clean.startsWith('javascript:') || clean.startsWith('data:')) return;
    try {
      const resolved = clean.startsWith('//') ? `https:${clean}` : new URL(clean, baseUrl).toString();
      if (!/^https?:\/\//i.test(resolved) || skipRe.test(resolved)) return;
      out.add(resolved);
    } catch {
      // Ignore malformed URL
    }
  };
  const iframeRe = /<iframe\b[^>]*\b(?:src|data-src|data-player|data-lazy-src)=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = iframeRe.exec(html)) !== null) {
    addUrl(m[1]);
  }
  const playerPhpRe = /["']((?:https?:)?\/\/[^"'\s<>]*player\.php\?id=[^"'\s<>]+)["']/gi;
  while ((m = playerPhpRe.exec(html)) !== null) {
    addUrl(m[1]);
  }
  return Array.from(out).slice(0, 3);
}

export async function resolveMediaFromHtmlWithIframes(
  html: string,
  mode: string,
  baseUrl: string,
  http?: HttpJsonFetcher,
  depth = 0,
  visited = new Set<string>()
): Promise<{url: string; referer?: string; frameUrl?: string} | null> {
  const direct = resolveMediaFromHtml(html, mode, baseUrl);
  if (direct) {
    return {url: direct, referer: baseUrl, frameUrl: baseUrl};
  }
  if (mode !== 'thumbnail') {
    const scriptStreamMatch = html.match(
      /["'](https?:\/\/[^"'\s\\<>]+(?:\.m3u8|\.mp4|\/hls\/[^"'\s\\<>]+)(?:\?[^"'\s\\<>]*)?)["']/i
    );
    if (scriptStreamMatch?.[1]) {
      return {
        url: unescapeJsonString(scriptStreamMatch[1]),
        referer: baseUrl,
        frameUrl: baseUrl,
      };
    }
  }
  if (!http || depth >= 2) return null;
  visited.add(baseUrl);
  const frames = extractEmbeddedIframeUrls(html, baseUrl).filter((u) => !visited.has(u));
  for (const frameUrl of frames) {
    visited.add(frameUrl);
    try {
      const res = await http.fetchText(frameUrl, {Referer: baseUrl});
      if (res.status >= 200 && res.status < 400 && res.text) {
        const nested = await resolveMediaFromHtmlWithIframes(
          res.text,
          mode,
          res.finalUrl || frameUrl,
          http,
          depth + 1,
          visited
        );
        if (nested) return nested;
      }
    } catch {
      // Ignore unreachable frame
    }
  }
  return null;
}

function unescapeJsonString(raw: string): string {
  return raw
    .replace(/\\u0026/gi, '&')
    .replace(/\\u002F/gi, '/')
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&');
}

function sanitizeDebridKey(raw: string): string {
  return raw.replace(/[\r\n\t\0\s]+/g, '').trim().slice(0, 256);
}

export async function verifyDebridAccount(
  debrid: DebridConfig,
  http: HttpJsonFetcher
): Promise<DebridAccountStatus> {
  const key = sanitizeDebridKey(debrid.apiKey || '');
  if (!key) {
    return {
      ok: false,
      provider: debrid.provider,
      error: 'Debrid API anahtarı boş olamaz.',
    };
  }
  try {
    if (debrid.provider === 'realdebrid') {
      const res = await http.fetchText('https://api.real-debrid.com/rest/1.0/user', {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
        'User-Agent': BROWSER_USER_AGENT,
      });
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          provider: 'realdebrid',
          error: 'Real-Debrid API anahtarı geçersiz veya yetkisi iptal edilmiş.',
        };
      }
      if (res.status < 200 || res.status >= 300 || !res.text) {
        return {
          ok: false,
          provider: 'realdebrid',
          error: `Real-Debrid doğrulama yanıtı alınamadı (HTTP ${res.status}).`,
        };
      }
      const data = JSON.parse(res.text) as {
        username?: string;
        type?: string;
        expiration?: string;
      };
      return {
        ok: true,
        provider: 'realdebrid',
        username: data.username || 'Real-Debrid',
        isPremium: data.type === 'premium',
        expiresAt: data.expiration ? String(data.expiration).slice(0, 10) : undefined,
      };
    }

    const res = await http.fetchText('https://api.alldebrid.com/v4/user?agent=MorphMobile', {
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
      'User-Agent': BROWSER_USER_AGENT,
    });
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        provider: 'alldebrid',
        error: 'AllDebrid API anahtarı geçersiz veya süresi dolmuş.',
      };
    }
    if (!res.text) {
      return {
        ok: false,
        provider: 'alldebrid',
        error: `AllDebrid doğrulama yanıtı alınamadı (HTTP ${res.status}).`,
      };
    }
    const json = JSON.parse(res.text) as {
      status?: string;
      error?: {code?: string; message?: string};
      data?: {user?: {username?: string; isPremium?: boolean; premiumUntil?: number}};
    };
    if (json.status !== 'success') {
      return {
        ok: false,
        provider: 'alldebrid',
        error: json.error?.message || 'AllDebrid API anahtarı doğrulanamadı.',
      };
    }
    const u = json.data?.user;
    const expiresAt =
      typeof u?.premiumUntil === 'number' && u.premiumUntil > 0
        ? new Date(u.premiumUntil * 1000).toISOString().slice(0, 10)
        : undefined;
    return {
      ok: true,
      provider: 'alldebrid',
      username: u?.username || 'AllDebrid',
      isPremium: Boolean(u?.isPremium),
      expiresAt,
    };
  } catch (err) {
    return {
      ok: false,
      provider: debrid.provider,
      error: err instanceof Error ? err.message : 'Debrid bağlantı hatası.',
    };
  }
}

export async function resolveViaDebrid(
  normalizedUrl: string,
  debrid: DebridConfig,
  http: HttpJsonFetcher
): Promise<ResolvedMediaTarget | null> {
  const key = sanitizeDebridKey(debrid.apiKey || '');
  if (!key) return null;

  try {
    if (debrid.provider === 'realdebrid') {
      if (!http.postForm) return null;
      const res = await http.postForm(
        'https://api.real-debrid.com/rest/1.0/unrestrict/link',
        {link: normalizedUrl},
        {
          Authorization: `Bearer ${key}`,
          Accept: 'application/json',
          'User-Agent': BROWSER_USER_AGENT,
        }
      );
      if (res.status === 401 || res.status === 403) {
        return {
          url: normalizedUrl,
          debridError: 'Real-Debrid API anahtarı geçersiz veya süresi dolmuş. Ayarlar > Deneysel bölümünden kontrol edin.',
        };
      }
      if (res.status >= 200 && res.status < 300 && res.text) {
        const json = JSON.parse(res.text) as {
          download?: string;
          filename?: string;
          filesize?: number;
        };
        if (json.download && /^https?:\/\//i.test(json.download)) {
          return {
            url: json.download,
            suggestedName: json.filename ? sanitizeSuggestedFilename(json.filename, 'debrid-file') : undefined,
            expectedBytes: typeof json.filesize === 'number' && json.filesize > 0 ? json.filesize : undefined,
          };
        }
      }
      return null;
    }

    const apiUrl = `https://api.alldebrid.com/v4/link/unlock?agent=MorphMobile&link=${encodeURIComponent(normalizedUrl)}`;
    const res = await http.fetchText(apiUrl, {
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
      'User-Agent': BROWSER_USER_AGENT,
    });
    if (res.status === 401 || res.status === 403) {
      return {
        url: normalizedUrl,
        debridError: 'AllDebrid API anahtarı geçersiz veya süresi dolmuş. Ayarlar > Deneysel bölümünden kontrol edin.',
      };
    }
    if (res.text) {
      const json = JSON.parse(res.text) as {
        status?: string;
        error?: {code?: string; message?: string};
        data?: {link?: string; filename?: string; filesize?: number};
      };
      if (
        json.error?.code === 'AUTH_BAD_APIKEY' ||
        json.error?.code === 'AUTH_MISSING_APIKEY' ||
        json.error?.code === 'AUTH_USER_BANNED'
      ) {
        return {
          url: normalizedUrl,
          debridError: json.error.message || 'AllDebrid API anahtarı geçersiz.',
        };
      }
      if (json.status === 'success' && json.data?.link && /^https?:\/\//i.test(json.data.link)) {
        return {
          url: json.data.link,
          suggestedName: json.data.filename ? sanitizeSuggestedFilename(json.data.filename, 'debrid-file') : undefined,
          expectedBytes: typeof json.data.filesize === 'number' && json.data.filesize > 0 ? json.data.filesize : undefined,
        };
      }
    }
  } catch {
    // Allow direct cloud resolvers to run as fallback on transient errors
  }
  return null;
}

export async function resolvePlatformMedia(
  normalizedUrl: string,
  mode: string,
  http: HttpJsonFetcher,
  preferredQuality?: string,
  options?: ResolvePlatformMediaOptions
): Promise<ResolvedMediaTarget | null> {
  // 0. Optional Personal Debrid Bridge (Real-Debrid / AllDebrid) for cloud & file-host links
  if (options?.debrid?.apiKey?.trim() && mode !== 'thumbnail' && !isSocialPlatformUrl(normalizedUrl)) {
    const debridResolved = await resolveViaDebrid(normalizedUrl, options.debrid, http);
    if (debridResolved) {
      return debridResolved;
    }
  }

  // 1. TikTok (HD watermark-free MP4, MP3 music, or cover via TikWM API)
  if (isTikTokUrl(normalizedUrl)) {
    try {
      const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(normalizedUrl)}&hd=1`;
      const res = await http.fetchText(apiUrl, {Accept: 'application/json'});
      if (res.status >= 200 && res.status < 300) {
        const json = JSON.parse(res.text);
        const data = json?.data;
        if (json?.code === 0 && data) {
          const base = sanitizeSuggestedBase(data.title || `tiktok-${data.id || Date.now()}`, 'tiktok');
          if (mode === 'thumbnail') {
            const cover = data.origin_cover || data.ai_dynamic_cover || data.cover;
            if (cover) return {url: new URL(cover, 'https://www.tikwm.com').toString(), suggestedName: `${base}-cover.jpg`};
          } else if (mode === 'audio') {
            const music = data.music || data.play;
            if (music) {
              const isMp3 = String(music).includes('.mp3') || Boolean(data.music);
              return {
                url: new URL(music, 'https://www.tikwm.com').toString(),
                suggestedName: `${base}.${isMp3 ? 'mp3' : 'mp4'}`,
              };
            }
          } else {
            const video = data.hdplay || data.play || data.wmplay;
            if (video) {
              return {url: new URL(video, 'https://www.tikwm.com').toString(), suggestedName: `${base}.mp4`};
            }
            if (Array.isArray(data.images) && data.images[0]) {
              return {url: data.images[0], suggestedName: `${base}.jpg`};
            }
          }
        }
      }
    } catch {
      // Fall through to generic HTML resolver
    }
  }

  // 2. X / Twitter (FxTwitter primary + official Twitter Syndication CDN fallback)
  const tw = extractTwitterStatusPath(normalizedUrl);
  if (tw) {
    const base = sanitizeSuggestedBase(`x-${tw.user}-${tw.id}`, `x-${tw.id}`);
    try {
      const res = await http.fetchText(`https://api.fxtwitter.com/${tw.user}/status/${tw.id}`, {
        Accept: 'application/json',
        'User-Agent': `Morph/${MORPH_AGENT_VERSION}`,
      });
      if (res.status >= 200 && res.status < 300) {
        const json = JSON.parse(res.text);
        const tweet = json?.tweet;
        const media = tweet?.media;
        if (media) {
          if (mode === 'thumbnail') {
            const thumb =
              media.videos?.[0]?.thumbnail_url ||
              media.photos?.[0]?.url ||
              media.all?.[0]?.thumbnail_url ||
              media.all?.[0]?.url;
            if (thumb) return {url: thumb, suggestedName: `${base}-cover.jpg`};
          } else {
            const vid = media.videos?.[0];
            if (vid) {
              const mp4Variants = Array.isArray(vid.variants)
                ? vid.variants
                    .filter((v: {content_type?: string; url?: string}) =>
                      String(v.content_type || '').includes('mp4') && Boolean(v.url)
                    )
                    .sort(
                      (a: {bitrate?: number}, b: {bitrate?: number}) =>
                        (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0)
                    )
                : [];
              const bestUrl = mp4Variants[0]?.url || vid.url;
              if (bestUrl) return {url: bestUrl, suggestedName: `${base}.mp4`};
            }
            if (media.photos?.[0]?.url) {
              return {url: media.photos[0].url, suggestedName: `${base}.jpg`};
            }
          }
        }
      }
    } catch {
      // Fall through to official Twitter Syndication fallback
    }

    // Fallback: Official Twitter Syndication API (no auth, no Cloudflare)
    try {
      const numId = Number(tw.id);
      const token = Number.isFinite(numId)
        ? ((numId / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '')
        : '4c2mmul6mnh';
      const synRes = await http.fetchText(
        `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(tw.id)}&lang=en&token=${encodeURIComponent(token)}`,
        {Accept: 'application/json', 'User-Agent': BROWSER_USER_AGENT}
      );
      if (synRes.status >= 200 && synRes.status < 300 && synRes.text) {
        const syn = JSON.parse(synRes.text) as {
          video?: {
            poster?: string;
            variants?: Array<{type?: string; src?: string}>;
          };
          photos?: Array<{url?: string}>;
          mediaDetails?: Array<{
            type?: string;
            media_url_https?: string;
            video_info?: {variants?: Array<{content_type?: string; bitrate?: number; url?: string}>};
          }>;
        };
        if (mode === 'thumbnail') {
          const thumb =
            syn.video?.poster ||
            syn.photos?.[0]?.url ||
            syn.mediaDetails?.[0]?.media_url_https;
          if (thumb) return {url: thumb, suggestedName: `${base}-cover.jpg`};
        } else {
          const mdVid = syn.mediaDetails?.find((m) => m.video_info?.variants?.length);
          const mdMp4s = (mdVid?.video_info?.variants || [])
            .filter((v) => String(v.content_type || '').includes('mp4') && Boolean(v.url))
            .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
          if (mdMp4s[0]?.url) {
            return {url: mdMp4s[0].url, suggestedName: `${base}.mp4`};
          }
          const synMp4s = (syn.video?.variants || []).filter(
            (v) => String(v.type || '').includes('mp4') && Boolean(v.src)
          );
          if (synMp4s.length > 0) {
            const best = synMp4s[synMp4s.length - 1];
            if (best?.src) return {url: best.src, suggestedName: `${base}.mp4`};
          }
          const photoUrl = syn.photos?.[0]?.url || syn.mediaDetails?.[0]?.media_url_https;
          if (photoUrl) {
            return {url: photoUrl, suggestedName: `${base}.jpg`};
          }
        }
      }
    } catch {
      // Fall through
    }
  }

  // 3. Reddit (v.redd.it with HLS/audio track + post .json + vxreddit fallback for server IPs)
  if (isRedditUrl(normalizedUrl)) {
    try {
      const parsed = new URL(normalizedUrl);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
      if (host === 'v.redd.it') {
        const vidId = parsed.pathname.split('/').filter(Boolean)[0];
        if (vidId && mode !== 'thumbnail') {
          // Prefer HLSPlaylist.m3u8 which includes synchronized audio + highest video quality
          return {
            url: `https://v.redd.it/${vidId}/HLSPlaylist.m3u8`,
            suggestedName: `reddit-${vidId}.mp4`,
          };
        }
      }
      // Follow shortlinks like redd.it or reddit.com/r/.../s/... first if needed
      let postUrl = normalizedUrl;
      if (host === 'redd.it' || parsed.pathname.includes('/s/')) {
        const redir = await http.fetchText(normalizedUrl, {'User-Agent': BROWSER_USER_AGENT});
        if (redir.finalUrl) postUrl = redir.finalUrl;
      }
      const cleanPost = new URL(postUrl);
      cleanPost.search = '';
      cleanPost.hash = '';
      const jsonUrl = `${cleanPost.toString().replace(/\/+$/, '')}.json?raw_json=1`;
      const res = await http.fetchText(jsonUrl, {
        Accept: 'application/json',
        'User-Agent': BROWSER_USER_AGENT,
      });
      if (res.status >= 200 && res.status < 300) {
        const data = JSON.parse(res.text);
        const post = Array.isArray(data) ? data[0]?.data?.children?.[0]?.data : data?.data?.children?.[0]?.data;
        if (post) {
          const base = sanitizeSuggestedBase(post.title || `reddit-${post.id || Date.now()}`, 'reddit');
          if (mode === 'thumbnail') {
            const previewImg = post.preview?.images?.[0]?.source?.url || post.thumbnail;
            if (previewImg && /^https?:\/\//i.test(previewImg)) {
              return {url: previewImg.replace(/&amp;/g, '&'), suggestedName: `${base}-cover.jpg`};
            }
          } else {
            const rVid =
              post.secure_media?.reddit_video ||
              post.media?.reddit_video ||
              post.preview?.reddit_video_preview ||
              post.crosspost_parent_list?.[0]?.secure_media?.reddit_video;
            if (rVid) {
              const hasAudio = rVid.has_audio !== false && !rVid.is_gif;
              if (hasAudio && typeof rVid.hls_url === 'string' && /^https?:\/\//i.test(rVid.hls_url)) {
                return {
                  url: String(rVid.hls_url).replace(/&amp;/g, '&'),
                  suggestedName: `${base}.mp4`,
                  durationSec: Number(rVid.duration) || undefined,
                };
              }
              if (typeof rVid.fallback_url === 'string' && /^https?:\/\//i.test(rVid.fallback_url)) {
                const videoClean = String(rVid.fallback_url).split('?')[0];
                const audioUrl = hasAudio
                  ? videoClean.replace(/\/DASH_[^/]+\.mp4$/i, '/DASH_AUDIO_128.mp4')
                  : undefined;
                return {
                  url: videoClean,
                  audioUrl: audioUrl && audioUrl !== videoClean ? audioUrl : undefined,
                  suggestedName: `${base}.mp4`,
                  durationSec: Number(rVid.duration) || undefined,
                };
              }
            }
            const dest = post.url_overridden_by_dest || post.url;
            if (typeof dest === 'string' && /\.(?:jpg|jpeg|png|webp|gif|mp4)(?:\?|$)/i.test(dest)) {
              const ext = dest.split('?')[0].split('.').pop() || 'jpg';
              return {url: dest, suggestedName: `${base}.${ext}`};
            }
          }
        }
      }

      // Fallback when Reddit blocks server/datacenter IPs with HTTP 403: vxreddit.com embed proxy
      const vxUrl = `https://vxreddit.com${cleanPost.pathname}`;
      const vxRes = await http.fetchText(vxUrl, {
        'User-Agent': 'Discordbot/2.0 (+https://discordapp.com)',
        Accept: 'text/html,application/xhtml+xml',
      });
      if (vxRes.status >= 200 && vxRes.status < 300 && vxRes.text) {
        const vxTitle = extractMetaTag(vxRes.text, ['og:title']) || 'reddit-media';
        const base = sanitizeSuggestedBase(vxTitle, 'reddit');
        const vxVideo = extractMetaTag(vxRes.text, ['og:video:secure_url', 'og:video', 'twitter:player:stream']);
        const vxImage = extractMetaTag(vxRes.text, ['og:image', 'twitter:image']);
        if (mode === 'thumbnail' && vxImage && /^https?:\/\//i.test(vxImage)) {
          return {url: vxImage, suggestedName: `${base}-cover.jpg`};
        }
        if (vxVideo && /^https?:\/\//i.test(vxVideo) && !isLikelyHtmlEmbed(vxVideo)) {
          return {url: vxVideo, suggestedName: `${base}.mp4`};
        }
        if (vxImage && /^https?:\/\//i.test(vxImage)) {
          return {url: vxImage, suggestedName: `${base}.jpg`};
        }
      }
    } catch {
      // Fall through
    }
  }

  // 4. Instagram Reels / Posts / Share links (multi-strategy extraction, never returns placeholder/empty)
  if (isInstagramUrl(normalizedUrl)) {
    // Reels are always video content. When the caller asks for video/audio, never fall
    // back to the cover image (display_url / image_versions2) — that is what made reels
    // download as a .jpg. Skipping the image fallback lets the engine chain (native yt-dlp)
    // resolve the real video stream instead.
    const igIsReel =
      /\/(?:reel|reels)\//i.test(normalizedUrl) || /\/share\/reel\//i.test(normalizedUrl);
    const igVideoOrAudio = mode === 'video' || mode === 'audio';
    let igCode = extractInstagramShortcode(normalizedUrl);

    // Resolve /share/reel/... or /share/p/... redirect links to obtain the real shortcode
    if (!igCode && /\/share\//i.test(normalizedUrl)) {
      try {
        const sharePage = await http.fetchText(normalizedUrl, {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml',
        });
        if (sharePage.text) {
          const canonMatch =
            sharePage.text.match(/property=["']og:url["'][^>]+content=["']([^"']+)["']/i) ||
            sharePage.text.match(/rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
            sharePage.text.match(/https?:\/\/(?:www\.)?instagram\.com\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]{5,32})/i);
          if (canonMatch?.[1]) {
            igCode = canonMatch[1].startsWith('http')
              ? extractInstagramShortcode(canonMatch[1])
              : canonMatch[1];
          }
        }
      } catch {
        // Continue
      }
    }

    if (igCode) {
      const base = `instagram-${igCode}`;
      const isValidIgMediaUrl = (u: string) =>
        /^https?:\/\//i.test(u) &&
        !u.includes('static.cdninstagram.com/rsrc.php') &&
        !u.includes('/rsrc.php/') &&
        !isLikelyHtmlEmbed(u);

      const parseIgHtmlOrJson = (rawText: string): ResolvedMediaTarget | null => {
        if (mode !== 'thumbnail') {
          const videoPatterns = [
            /"video_url"\s*:\s*"([^"]+)"/,
            /\\"video_url\\"\s*:\s*\\"([^\\"]+)\\"/,
            /"playable_url_quality_hd"\s*:\s*"([^"]+)"/,
            /"playable_url"\s*:\s*"([^"]+)"/,
            /"video_versions"\s*:\s*\[\s*\{[^}]*"url"\s*:\s*"([^"]+)"/,
            /(https:\\\/\\\/scontent[^"\\]+\.mp4[^"\\]*)/i,
            /(https:\/\/scontent[^"'\s<>]+\.mp4[^"'\s<>]*)/i,
          ];
          for (const pat of videoPatterns) {
            const m = rawText.match(pat);
            if (m?.[1]) {
              const candidate = unescapeJsonString(m[1]);
              if (isValidIgMediaUrl(candidate)) {
                return {url: candidate, suggestedName: `${base}.mp4`};
              }
            }
          }
        }
        const imgPatterns = [
          /class=["']EmbeddedMediaImage["'][^>]+src=["']([^"']+)["']/i,
          /"display_url"\s*:\s*"([^"]+)"/,
          /\\"display_url\\"\s*:\s*\\"([^\\"]+)\\"/,
          /"image_versions2"\s*:\s*\{\s*"candidates"\s*:\s*\[\s*\{[^}]*"url"\s*:\s*"([^"]+)"/,
        ];
        const hasVideoIndicator = /"is_video"\s*:\s*true|"video_url"\s*:|"video_versions"\s*:/i.test(rawText);
        if (mode === 'thumbnail' || (!hasVideoIndicator && !(igIsReel && igVideoOrAudio))) {
          for (const pat of imgPatterns) {
            const m = rawText.match(pat);
            if (m?.[1]) {
              const candidate = unescapeJsonString(m[1]);
              if (isValidIgMediaUrl(candidate)) {
                return {url: candidate, suggestedName: `${base}.jpg`};
              }
            }
          }
        }
        return null;
      };

      const igDesktopUa =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
      const igCookie = (options?.cookie || '').trim();
      const igCookieHdr: Record<string, string> = igCookie ? {Cookie: igCookie} : {};

      const extractMediaFromGraphNode = (media: Record<string, unknown> | undefined): ResolvedMediaTarget | null => {
        if (!media || typeof media !== 'object') return null;
        if (mode !== 'thumbnail') {
          if (typeof media.video_url === 'string' && isValidIgMediaUrl(media.video_url)) {
            return {url: media.video_url, suggestedName: `${base}.mp4`};
          }
          const vv = media.video_versions as Array<{url?: string}> | undefined;
          if (Array.isArray(vv)) {
            for (const item of vv) {
              if (typeof item?.url === 'string' && isValidIgMediaUrl(item.url)) {
                return {url: item.url, suggestedName: `${base}.mp4`};
              }
            }
          }
          const sidecar = (media.edge_sidecar_to_children as {edges?: Array<{node?: Record<string, unknown>}>} | undefined)?.edges;
          if (Array.isArray(sidecar)) {
            for (const edge of sidecar) {
              const found = extractMediaFromGraphNode(edge?.node);
              if (found) return found;
            }
          }
        }
        if (
          typeof media.display_url === 'string' &&
          isValidIgMediaUrl(media.display_url) &&
          (mode === 'thumbnail' || (!media.is_video && !(igIsReel && igVideoOrAudio)))
        ) {
          return {url: media.display_url, suggestedName: `${base}.jpg`};
        }
        return null;
      };

      // Strategy 4a: Modern Instagram Polaris GraphQL POST (works anonymously on mobile/residential IPs + with WebView cookies)
      if (http.postForm) {
        const docIds = ['8845758582119845', '10015901848480474'];
        const lsdToken = 'AVqbxe3J_YA';
        for (const docId of docIds) {
          try {
            const gqlPost = await http.postForm(
              'https://www.instagram.com/graphql/query',
              {
                av: '0',
                __d: 'www',
                __user: '0',
                __a: '1',
                __req: '3',
                dpr: '2',
                lsd: lsdToken,
                fb_api_caller_class: 'RelayModern',
                fb_api_req_friendly_name: 'PolarisPostActionLoadPostQueryQuery',
                variables: JSON.stringify({
                  shortcode: igCode,
                  fetch_tagged_user_count: null,
                  hoisted_comment_id: null,
                  hoisted_reply_id: null,
                }),
                server_timestamps: 'true',
                doc_id: docId,
              },
              {
                'User-Agent': igDesktopUa,
                Accept: '*/*',
                'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
                'X-IG-App-ID': '936619743392459',
                'X-FB-LSD': lsdToken,
                'X-ASBD-ID': '129477',
                'Sec-Fetch-Site': 'same-origin',
                Origin: 'https://www.instagram.com',
                Referer: `https://www.instagram.com/p/${igCode}/`,
                ...igCookieHdr,
              }
            );
            if (gqlPost.status >= 200 && gqlPost.status < 300 && gqlPost.text) {
              try {
                const parsed = JSON.parse(gqlPost.text) as {
                  data?: {xdt_shortcode_media?: Record<string, unknown>; shortcode_media?: Record<string, unknown>};
                };
                const found =
                  extractMediaFromGraphNode(parsed?.data?.xdt_shortcode_media) ||
                  extractMediaFromGraphNode(parsed?.data?.shortcode_media);
                if (found) return found;
              } catch {
                const fallbackFound = parseIgHtmlOrJson(gqlPost.text);
                if (fallbackFound) return fallbackFound;
              }
            }
          } catch {
            // Try next doc_id / strategy
          }
        }
      }

      // Strategy 4b: Authenticated JSON endpoint when WebView / Profile cookies are present
      if (igCookie) {
        try {
          const authJsonRes = await http.fetchText(`https://www.instagram.com/p/${igCode}/?__a=1&__d=dis`, {
            'User-Agent': igDesktopUa,
            Accept: 'application/json',
            'X-IG-App-ID': '936619743392459',
            Referer: `https://www.instagram.com/p/${igCode}/`,
            ...igCookieHdr,
          });
          if (authJsonRes.status >= 200 && authJsonRes.status < 300 && authJsonRes.text) {
            const found = parseIgHtmlOrJson(authJsonRes.text);
            if (found) return found;
          }
        } catch {
          // Try next strategy
        }
      }

      // Strategy 4c: Instagram captioned embed pages (/p/ and /reel/) with desktop Chrome headers
      const embedTargets = [
        `https://www.instagram.com/p/${igCode}/embed/captioned/`,
        `https://www.instagram.com/reel/${igCode}/embed/captioned/`,
      ];
      for (const embedUrl of embedTargets) {
        try {
          const res = await http.fetchText(embedUrl, {
            'User-Agent': igDesktopUa,
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8',
            'Sec-Fetch-Dest': 'iframe',
            'Sec-Fetch-Mode': 'navigate',
            'Sec-Fetch-Site': 'cross-site',
            Referer: 'https://www.google.com/',
            ...igCookieHdr,
          });
          if (res.status >= 200 && res.status < 300 && res.text) {
            const found = parseIgHtmlOrJson(res.text);
            if (found) return found;
          }
        } catch {
          // Try next strategy
        }
      }

      // Strategy 4d: Legacy Instagram GraphQL shortcode_media GET query
      try {
        const gqlUrl = `https://www.instagram.com/graphql/query/?query_hash=b3055c01b4b222b8a47dc12b090e4e64&variables=${encodeURIComponent(
          JSON.stringify({shortcode: igCode})
        )}`;
        const gql = await http.fetchText(gqlUrl, {
          'User-Agent': igDesktopUa,
          Accept: 'application/json',
          'X-IG-App-ID': '936619743392459',
          Referer: `https://www.instagram.com/p/${igCode}/`,
          ...igCookieHdr,
        });
        if (gql.status >= 200 && gql.status < 300 && gql.text) {
          const parsed = JSON.parse(gql.text) as {data?: {shortcode_media?: Record<string, unknown>}};
          const found = extractMediaFromGraphNode(parsed?.data?.shortcode_media);
          if (found) return found;
        }
      } catch {
        // Try next strategy
      }

      // Strategy 4e: Public embed meta mirrors (kkinstagram / ddinstagram / vxinstagram) when Instagram blocks anonymous IPs
      const mirrorUrls = [
        `https://www.kkinstagram.com/p/${igCode}`,
        `https://d.ddinstagram.com/p/${igCode}`,
        `https://www.vxinstagram.com/p/${igCode}`,
      ];
      for (const mirrorUrl of mirrorUrls) {
        try {
          const mirrorRes = await http.fetchText(mirrorUrl, {
            'User-Agent': 'TelegramBot (like TwitterBot)',
            Accept: 'text/html,application/xhtml+xml',
          });
          if (mirrorRes.status >= 200 && mirrorRes.status < 300 && mirrorRes.text) {
            const extracted = resolveMediaFromHtml(mirrorRes.text, mode, mirrorUrl);
            if (extracted && isValidIgMediaUrl(extracted)) {
              const isImg = mode === 'thumbnail' || /\.(?:jpe?g|png|webp)(?:$|\?)/i.test(extracted);
              return {
                url: extracted,
                suggestedName: `${base}.${isImg ? 'jpg' : 'mp4'}`,
              };
            }
          }
        } catch {
          // Try next mirror
        }
      }
    }
  }

  // 5. YouTube (Cover art everywhere + Innertube direct stream on mobile/residential IPs)
  const ytId = extractYouTubeId(normalizedUrl);
  if (ytId) {
    if (mode === 'thumbnail') {
      return {
        url: `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`,
        suggestedName: `youtube-${ytId}-cover.jpg`,
      };
    }
    if (http.postJson) {
      let visitorData = '';
      try {
        const embedPage = await http.fetchText(`https://www.youtube.com/embed/${ytId}`, {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html',
        });
        if (embedPage.status >= 200 && embedPage.status < 300 && embedPage.text) {
          const vdMatch =
            embedPage.text.match(/"VISITOR_DATA"\s*:\s*"([^"]+)"/) ||
            embedPage.text.match(/"visitorData"\s*:\s*"([^"]+)"/);
          if (vdMatch?.[1]) visitorData = vdMatch[1];
        }
      } catch {
        // Proceed without visitorData if embed fetch fails
      }

      const clients: Array<{clientId: string; clientVer: string; ua: string; ctx: Record<string, unknown>}> = [
        {
          clientId: '28',
          clientVer: '1.60.19',
          ua: 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
          ctx: {
            clientName: 'ANDROID_VR',
            clientVersion: '1.60.19',
            deviceMake: 'Oculus',
            deviceModel: 'Quest 3',
            androidSdkVersion: 32,
            osName: 'Android',
            osVersion: '12L',
            hl: 'en',
            gl: 'US',
            ...(visitorData ? {visitorData} : {}),
          },
        },
        {
          clientId: '5',
          clientVer: '20.10.4',
          ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
          ctx: {
            clientName: 'IOS',
            clientVersion: '20.10.4',
            deviceMake: 'Apple',
            deviceModel: 'iPhone16,2',
            osName: 'iPhone',
            osVersion: '18.3.2.22D82',
            hl: 'en',
            gl: 'US',
            ...(visitorData ? {visitorData} : {}),
          },
        },
        {
          clientId: '3',
          clientVer: '20.10.38',
          ua: 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
          ctx: {
            clientName: 'ANDROID',
            clientVersion: '20.10.38',
            androidSdkVersion: 34,
            osName: 'Android',
            osVersion: '14',
            hl: 'en',
            gl: 'US',
            ...(visitorData ? {visitorData} : {}),
          },
        },
      ];

      let sawBotLoginRequired = false;
      let lastTitle = '';

      for (const c of clients) {
        try {
          const reqHeaders: Record<string, string> = {
            'Content-Type': 'application/json',
            'User-Agent': c.ua,
            'X-YouTube-Client-Name': c.clientId,
            'X-YouTube-Client-Version': c.clientVer,
          };
          if (visitorData) reqHeaders['X-Goog-Visitor-Id'] = visitorData;

          const playerRes = await http.postJson(
            'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
            {
              videoId: ytId,
              contentCheckOk: true,
              racyCheckOk: true,
              context: {client: c.ctx},
            },
            reqHeaders
          );
          if (playerRes.status >= 200 && playerRes.status < 300) {
            const pJson = JSON.parse(playerRes.text);
            const playStatus = String(pJson?.playabilityStatus?.status || '');
            if (playStatus === 'LOGIN_REQUIRED') {
              sawBotLoginRequired = true;
            }
            const title = sanitizeSuggestedBase(
              pJson?.videoDetails?.title || `youtube-${ytId}`,
              `youtube-${ytId}`
            );
            lastTitle = title;
            const durationSec = Number(pJson?.videoDetails?.lengthSeconds) || undefined;

            interface YtFormat {
              url?: string;
              mimeType?: string;
              height?: number;
              bitrate?: number;
              contentLength?: string | number;
            }

            const formats: YtFormat[] = pJson?.streamingData?.formats || [];
            const adaptive: YtFormat[] = pJson?.streamingData?.adaptiveFormats || [];
            const hlsManifestUrl =
              typeof pJson?.streamingData?.hlsManifestUrl === 'string'
                ? pJson.streamingData.hlsManifestUrl
                : '';

            const audioCandidates = adaptive
              .filter((f) => Boolean(f.url) && String(f.mimeType || '').startsWith('audio/'))
              .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
            const bestM4aAudio =
              audioCandidates.find((f) => String(f.mimeType || '').includes('mp4')) || audioCandidates[0];

            if (mode === 'audio') {
              if (bestM4aAudio?.url) {
                const ext = String(bestM4aAudio.mimeType || '').includes('mp4') ? 'm4a' : 'webm';
                const expectedBytes = Number(bestM4aAudio.contentLength) || undefined;
                return {
                  url: bestM4aAudio.url,
                  suggestedName: `${title}.${ext}`,
                  headers: {'User-Agent': c.ua},
                  expectedBytes,
                  durationSec,
                };
              }
            }

            const targetH =
              preferredQuality && preferredQuality !== 'best'
                ? parseInt(preferredQuality.match(/^(\d{3,4})/)?.[1] || preferredQuality.replace(/\D+/g, ''), 10) || 0
                : 0;
            const MAX_COMFORT_BYTES = 1_200_000_000;

            // High-quality adaptive H.264/MP4 video + M4A audio (used when >360p requested or no muxed stream exists)
            const adaptiveMp4Videos = adaptive
              .filter(
                (f) =>
                  Boolean(f.url) &&
                  String(f.mimeType || '').includes('video/mp4') &&
                  (Number(f.height) || 0) > 0
              )
              .sort((a, b) => {
                const hDiff = (Number(b.height) || 0) - (Number(a.height) || 0);
                if (hDiff !== 0) return hDiff;
                const aAvc = String(a.mimeType || '').includes('avc1') ? 1 : 0;
                const bAvc = String(b.mimeType || '').includes('avc1') ? 1 : 0;
                return bAvc - aAvc;
              });

            const muxed = formats
              .filter((f) => Boolean(f.url) && String(f.mimeType || '').includes('mp4'))
              .sort((a, b) => (Number(b.height) || 0) - (Number(a.height) || 0));
            const maxMuxedH = Number(muxed[0]?.height) || 0;

            if ((targetH === 0 || targetH > maxMuxedH) && adaptiveMp4Videos.length > 0 && bestM4aAudio?.url) {
              const effectiveCap = targetH > 0 ? targetH : 1080;
              let vPool = adaptiveMp4Videos.filter((f) => (Number(f.height) || 0) <= effectiveCap);
              if (vPool.length === 0) vPool = [adaptiveMp4Videos[adaptiveMp4Videos.length - 1]];
              const bestPoolH = Number(vPool[0]?.height) || 0;
              const avcAtBestTier = vPool.filter(
                (f) =>
                  (Number(f.height) || 0) === bestPoolH &&
                  String(f.mimeType || '').includes('avc1')
              );
              if (avcAtBestTier.length > 0) {
                const lowerTier = vPool.filter((f) => (Number(f.height) || 0) < bestPoolH);
                vPool = [...avcAtBestTier, ...lowerTier];
              }
              const chosenVid =
                durationSec && durationSec >= 2700
                  ? vPool.find((f) => {
                      const len = Number(f.contentLength) || 0;
                      return len === 0 || len <= MAX_COMFORT_BYTES;
                    }) || vPool[vPool.length - 1]
                  : vPool[0];
              if (chosenVid?.url && (Number(chosenVid.height) || 0) > maxMuxedH) {
                const vBytes = Number(chosenVid.contentLength) || 0;
                const aBytes = Number(bestM4aAudio.contentLength) || 0;
                return {
                  url: chosenVid.url,
                  audioUrl: bestM4aAudio.url,
                  suggestedName: `${title}.mp4`,
                  headers: {'User-Agent': c.ua},
                  expectedBytes: vBytes > 0 && aBytes > 0 ? vBytes + aBytes : undefined,
                  durationSec,
                };
              }
            }

            if (muxed.length > 0) {
              let pool = targetH > 0 ? muxed.filter((f) => (Number(f.height) || 0) <= targetH) : muxed;
              if (pool.length === 0) pool = [muxed[muxed.length - 1]];
              const chosen =
                durationSec && durationSec >= 2700
                  ? pool.find((f) => {
                      const len = Number(f.contentLength) || 0;
                      return len === 0 || len <= MAX_COMFORT_BYTES;
                    }) || pool[pool.length - 1]
                  : pool[0];
              if (chosen?.url) {
                const expectedBytes = Number(chosen.contentLength) || undefined;
                return {
                  url: chosen.url,
                  suggestedName: `${title}.mp4`,
                  headers: {'User-Agent': c.ua},
                  expectedBytes,
                  durationSec,
                };
              }
            }

            if (hlsManifestUrl && /^https?:\/\//i.test(hlsManifestUrl)) {
              return {
                url: hlsManifestUrl,
                suggestedName: `${title}.mp4`,
                headers: {'User-Agent': c.ua},
                durationSec,
              };
            }
          }
        } catch {
          // Try next client profile
        }
      }

      if (sawBotLoginRequired) {
        return {
          url: normalizedUrl,
          isBotBlocked: true,
          suggestedName: lastTitle ? `${lastTitle}.mp4` : undefined,
        };
      }
    }
  }

  // 5b. SoundCloud (window.__sc_hydration + dynamic JS client_id -> progressive MP3 or HLS AAC stream)
  try {
    const scUrl = new URL(normalizedUrl);
    const scHost = scUrl.hostname.toLowerCase().replace(/^(?:www|m)\./, '');
    if (scHost === 'soundcloud.com' || scHost === 'on.soundcloud.com') {
      const desktopUa =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
      const pageRes = await http.fetchText(normalizedUrl, {
        'User-Agent': desktopUa,
        Accept: 'text/html,application/xhtml+xml',
      });
      if (pageRes.status >= 200 && pageRes.status < 300 && pageRes.text) {
        const hydMatch = pageRes.text.match(/window\.__sc_hydration\s*=\s*(\[[\s\S]*?\]);<\/script>/);
        if (hydMatch?.[1]) {
          const hyd = JSON.parse(hydMatch[1]) as Array<{
            hydratable?: string;
            data?: {
              title?: string;
              duration?: number;
              artwork_url?: string;
              user?: {avatar_url?: string};
              media?: {
                transcodings?: Array<{
                  url?: string;
                  preset?: string;
                  format?: {protocol?: string; mime_type?: string};
                }>;
              };
            };
          }>;
          const sound = hyd.find((x) => x.hydratable === 'sound')?.data;
          if (sound) {
            const base = sanitizeSuggestedBase(sound.title || 'soundcloud-track', 'soundcloud-track');
            const durationSec = sound.duration ? Math.round(sound.duration / 1000) : undefined;
            if (mode === 'thumbnail') {
              const art = (sound.artwork_url || sound.user?.avatar_url || '').replace('-large', '-t500x500');
              if (art && /^https?:\/\//i.test(art)) {
                return {url: art, suggestedName: `${base}-cover.jpg`};
              }
            }
            const transcodings = sound.media?.transcodings || [];
            if (transcodings.length > 0) {
              let clientId =
                cachedSoundCloudClientId && Date.now() - cachedSoundCloudClientIdTs < 6 * 60 * 60 * 1000
                  ? cachedSoundCloudClientId
                  : '';
              if (!clientId) {
                const jsUrls = Array.from(
                  pageRes.text.matchAll(/src=["'](https:\/\/a-v2\.sndcdn\.com\/assets\/[^"']+\.js)["']/g)
                ).map((m) => m[1]);
                for (const jsUrl of jsUrls.slice(-5).reverse()) {
                  try {
                    const jr = await http.fetchText(jsUrl, {'User-Agent': desktopUa});
                    const cm = jr.text.match(/client_id["']?\s*[:=]\s*["']([a-zA-Z0-9]{24,40})["']/);
                    if (cm?.[1]) {
                      clientId = cm[1];
                      cachedSoundCloudClientId = clientId;
                      cachedSoundCloudClientIdTs = Date.now();
                      break;
                    }
                  } catch {
                    // try next bundle
                  }
                }
              }
              if (clientId) {
                const ordered = [
                  ...transcodings.filter((t) => t.format?.protocol === 'progressive'),
                  ...transcodings.filter(
                    (t) => t.format?.protocol === 'hls' && String(t.format?.mime_type || '').includes('mp4')
                  ),
                  ...transcodings.filter((t) => t.format?.protocol === 'hls'),
                ];
                for (const tr of ordered) {
                  if (!tr.url) continue;
                  try {
                    const sep = tr.url.includes('?') ? '&' : '?';
                    const streamRes = await http.fetchText(`${tr.url}${sep}client_id=${encodeURIComponent(clientId)}`, {
                      'User-Agent': desktopUa,
                      Accept: 'application/json',
                    });
                    if (streamRes.status >= 200 && streamRes.status < 300 && streamRes.text) {
                      const sJson = JSON.parse(streamRes.text) as {url?: string};
                      if (sJson.url && /^https?:\/\//i.test(sJson.url)) {
                        const isProg = tr.format?.protocol === 'progressive';
                        return {
                          url: sJson.url,
                          suggestedName: `${base}.${isProg ? 'mp3' : 'm4a'}`,
                          durationSec,
                          headers: {'User-Agent': desktopUa},
                        };
                      }
                    }
                  } catch {
                    // try next transcoding
                  }
                }
              }
            }
          }
        }
      }
    }
  } catch {
    // Fall through
  }

  // 5c. Dailymotion (official player metadata JSON -> HLS qualities + poster)
  try {
    const dmUrl = new URL(normalizedUrl);
    const dmHost = dmUrl.hostname.toLowerCase().replace(/^(?:www|m|geo)\./, '');
    if (dmHost === 'dailymotion.com' || dmHost === 'dai.ly') {
      const dmId =
        dmHost === 'dai.ly'
          ? dmUrl.pathname.replace(/^\//, '').split('/')[0]
          : dmUrl.pathname.match(/\/(?:video|embed\/video)\/([a-zA-Z0-9]+)/i)?.[1];
      if (dmId && /^[a-zA-Z0-9]{4,20}$/.test(dmId)) {
        const metaRes = await http.fetchText(
          `https://www.dailymotion.com/player/metadata/video/${encodeURIComponent(dmId)}`,
          {'User-Agent': BROWSER_USER_AGENT, Accept: 'application/json'}
        );
        if (metaRes.status >= 200 && metaRes.status < 300 && metaRes.text) {
          const j = JSON.parse(metaRes.text) as {
            title?: string;
            duration?: number;
            posters?: Record<string, string>;
            qualities?: Record<string, Array<{type?: string; url?: string}>>;
          };
          const base = sanitizeSuggestedBase(j.title || `dailymotion-${dmId}`, `dailymotion-${dmId}`);
          if (mode === 'thumbnail' && j.posters) {
            const poster = j.posters['1080'] || j.posters['720'] || Object.values(j.posters)[0];
            if (poster && /^https?:\/\//i.test(poster)) {
              return {url: poster, suggestedName: `${base}-cover.jpg`};
            }
          }
          const qAuto = j.qualities?.auto?.[0]?.url;
          const anyStream =
            qAuto ||
            Object.values(j.qualities || {})
              .flat()
              .find((q) => q?.url && /^https?:\/\//i.test(q.url))?.url;
          if (anyStream && /^https?:\/\//i.test(anyStream)) {
            return {
              url: anyStream,
              suggestedName: `${base}.mp4`,
              durationSec: Number(j.duration) || undefined,
              headers: {Referer: 'https://www.dailymotion.com/'},
            };
          }
        }
      }
    }
  } catch {
    // Fall through
  }

  // 5d. Pinterest (pin.it redirect + v1.pinimg.com MP4/HLS video & i.pinimg.com/originals HD image)
  try {
    const pinUrl = new URL(normalizedUrl);
    const pinHost = pinUrl.hostname.toLowerCase().replace(/^www\./, '');
    if (pinHost === 'pin.it' || pinHost === 'pinterest.com' || pinHost.includes('.pinterest.') || pinHost.startsWith('pinterest.')) {
      const desktopUa =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
      const pRes = await http.fetchText(normalizedUrl, {
        'User-Agent': desktopUa,
        Accept: 'text/html,application/xhtml+xml',
      });
      if (pRes.status >= 200 && pRes.status < 300 && pRes.text) {
        const pinId = (pRes.finalUrl || normalizedUrl).match(/\/pin\/(\d+)/)?.[1] || 'pin';
        const rawTitle = extractMetaTag(pRes.text, ['og:title']) || pRes.text.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || `pinterest-${pinId}`;
        const base = sanitizeSuggestedBase(rawTitle.replace(/\s*\|\s*Pinterest.*$/i, ''), `pinterest-${pinId}`);
        const normHtml = pRes.text.replace(/\\\//g, '/').replace(/\\u002F/gi, '/');

        if (mode !== 'thumbnail') {
          const mp4Match = normHtml.match(/https?:\/\/v\d?\.pinimg\.com\/videos\/[A-Za-z0-9/_\-.]+\.mp4(?:\?[A-Za-z0-9=&_%-]+)?/i);
          if (mp4Match?.[0]) {
            return {url: mp4Match[0], suggestedName: `${base}.mp4`};
          }
          const hlsMatch = normHtml.match(/https?:\/\/v\d?\.pinimg\.com\/videos\/[A-Za-z0-9/_\-.]+\.m3u8(?:\?[A-Za-z0-9=&_%-]+)?/i);
          if (hlsMatch?.[0]) {
            return {url: hlsMatch[0], suggestedName: `${base}.mp4`};
          }
        }
        const origImg = normHtml.match(/https?:\/\/i\.pinimg\.com\/originals\/[A-Za-z0-9/_\-]+\.(?:jpe?g|png|webp|gif)/i);
        if (origImg?.[0]) {
          const ext = origImg[0].split('.').pop()?.toLowerCase() || 'jpg';
          return {url: origImg[0], suggestedName: `${base}.${ext}`};
        }
        const hiImg = normHtml.match(/https?:\/\/i\.pinimg\.com\/(?:1200x|736x)\/[A-Za-z0-9/_\-]+\.(?:jpe?g|png|webp)/i);
        if (hiImg?.[0]) {
          const ext = hiImg[0].split('.').pop()?.toLowerCase() || 'jpg';
          return {url: hiImg[0], suggestedName: `${base}.${ext}`};
        }
      }
    }
  } catch {
    // Fall through
  }

  // 5e. Bluesky (public ATProto API -> HLS video playlist or fullsize image)
  try {
    const bUrl = new URL(normalizedUrl);
    const bHost = bUrl.hostname.toLowerCase().replace(/^www\./, '');
    if (bHost === 'bsky.app') {
      const bm = bUrl.pathname.match(/^\/profile\/([^/]+)\/post\/([^/?#]+)/i);
      if (bm?.[1] && bm?.[2]) {
        const atUri = `at://${bm[1]}/app.bsky.feed.post/${bm[2]}`;
        const bRes = await http.fetchText(
          `https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(atUri)}&depth=0`,
          {Accept: 'application/json', 'User-Agent': BROWSER_USER_AGENT}
        );
        if (bRes.status >= 200 && bRes.status < 300 && bRes.text) {
          const bj = JSON.parse(bRes.text) as {
            thread?: {
              post?: {
                author?: {handle?: string};
                embed?: {
                  playlist?: string;
                  thumbnail?: string;
                  images?: Array<{fullsize?: string; thumb?: string}>;
                  media?: {
                    playlist?: string;
                    thumbnail?: string;
                    images?: Array<{fullsize?: string; thumb?: string}>;
                  };
                };
              };
            };
          };
          const embed = bj.thread?.post?.embed?.media || bj.thread?.post?.embed;
          const base = sanitizeSuggestedBase(`bsky-${bm[1]}-${bm[2]}`, `bsky-${bm[2]}`);
          if (embed) {
            if (mode === 'thumbnail') {
              const thumb = embed.thumbnail || embed.images?.[0]?.fullsize || embed.images?.[0]?.thumb;
              if (thumb && /^https?:\/\//i.test(thumb)) {
                return {url: thumb, suggestedName: `${base}-cover.jpg`};
              }
            }
            if (embed.playlist && /^https?:\/\//i.test(embed.playlist)) {
              return {url: embed.playlist, suggestedName: `${base}.mp4`};
            }
            if (embed.images?.[0]?.fullsize && /^https?:\/\//i.test(embed.images[0].fullsize)) {
              return {url: embed.images[0].fullsize, suggestedName: `${base}.jpg`};
            }
          }
        }
      }
    }
  } catch {
    // Fall through
  }

  // 5f. Twitch Clips (public GQL VideoAccessToken_Clip -> signed MP4 stream)
  try {
    const twUrl = new URL(normalizedUrl);
    const twHost = twUrl.hostname.toLowerCase().replace(/^(?:www|m)\./, '');
    if ((twHost === 'clips.twitch.tv' || twHost === 'twitch.tv') && http.postJson) {
      const slug =
        twHost === 'clips.twitch.tv'
          ? twUrl.pathname.replace(/^\//, '').split('/')[0]
          : twUrl.pathname.match(/\/clip\/([A-Za-z0-9_-]+)/i)?.[1];
      if (slug && /^[A-Za-z0-9_-]{8,120}$/.test(slug)) {
        const gqlRes = await http.postJson(
          'https://gql.twitch.tv/gql',
          {
            operationName: 'VideoAccessToken_Clip',
            variables: {slug},
            extensions: {
              persistedQuery: {
                version: 1,
                sha256Hash: '36b89d2507fce29e5ca551df756d27c1cfe079e2609642b4390aa4c35796eb11',
              },
            },
          },
          {
            'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko',
            'User-Agent': BROWSER_USER_AGENT,
          }
        );
        if (gqlRes.status >= 200 && gqlRes.status < 300 && gqlRes.text) {
          const tj = JSON.parse(gqlRes.text) as {
            data?: {
              clip?: {
                playbackAccessToken?: {signature?: string; value?: string};
                videoQualities?: Array<{quality?: string; sourceURL?: string}>;
              };
            };
          };
          const clip = tj.data?.clip;
          const sig = clip?.playbackAccessToken?.signature;
          const val = clip?.playbackAccessToken?.value;
          const qualities = clip?.videoQualities || [];
          if (sig && val && qualities.length > 0) {
            const targetH = preferredQuality ? parseInt(preferredQuality.replace(/\D+/g, ''), 10) || 0 : 0;
            const sorted = [...qualities].sort((a, b) => (Number(b.quality) || 0) - (Number(a.quality) || 0));
            const picked =
              (targetH > 0 ? sorted.find((q) => (Number(q.quality) || 0) <= targetH) : sorted[0]) || sorted[0];
            if (picked?.sourceURL && /^https?:\/\//i.test(picked.sourceURL)) {
              const signedUrl = `${picked.sourceURL}?sig=${encodeURIComponent(sig)}&token=${encodeURIComponent(val)}`;
              return {url: signedUrl, suggestedName: `${sanitizeSuggestedBase(`twitch-${slug}`, 'twitch-clip')}.mp4`};
            }
          }
        }
      }
    }
  } catch {
    // Fall through
  }

  // 5g. Facebook Public Videos / Reels (fb.watch & facebook.com/reel|/videos)
  try {
    const fbUrl = new URL(normalizedUrl);
    const fbHost = fbUrl.hostname.toLowerCase().replace(/^(?:www|m|mbasic|web)\./, '');
    if (fbHost === 'facebook.com' || fbHost === 'fb.watch') {
      const desktopUa =
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
      const fbRes = await http.fetchText(normalizedUrl, {
        'User-Agent': desktopUa,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
        'Sec-Fetch-Mode': 'navigate',
        ...(options?.cookie ? {Cookie: options.cookie} : {}),
      });
      if (fbRes.status >= 200 && fbRes.status < 300 && fbRes.text) {
        const patterns = [
          /"browser_native_hd_url"\s*:\s*"([^"]+)"/,
          /"playable_url_quality_hd"\s*:\s*"([^"]+)"/,
          /"browser_native_sd_url"\s*:\s*"([^"]+)"/,
          /"playable_url"\s*:\s*"([^"]+)"/,
        ];
        for (const pat of patterns) {
          const m = fbRes.text.match(pat);
          if (m?.[1]) {
            const candidate = unescapeJsonString(m[1]);
            if (/^https?:\/\//i.test(candidate) && !isLikelyHtmlEmbed(candidate)) {
              const fbTitle = extractMetaTag(fbRes.text, ['og:title']) || 'facebook-video';
              return {
                url: candidate,
                suggestedName: `${sanitizeSuggestedBase(fbTitle, 'facebook-video')}.mp4`,
              };
            }
          }
        }
      }
    }
  } catch {
    // Fall through
  }

  // 6. Pixeldrain (pixeldrain.com/u/<id>, /api/file/<id>)
  try {
    const pu = new URL(normalizedUrl);
    const phost = pu.hostname.toLowerCase().replace(/^www\./, '');
    if (phost === 'pixeldrain.com' || phost === 'pixeldrain.dev') {
      const m = pu.pathname.match(/\/(?:u|l|api\/file)\/([A-Za-z0-9_-]{4,32})/i);
      const fileId = m?.[1];
      if (fileId) {
        if (mode === 'thumbnail') {
          return {
            url: `https://pixeldrain.com/api/file/${fileId}/thumbnail`,
            suggestedName: `pixeldrain-${fileId}.jpg`,
          };
        }
        let suggestedName = `pixeldrain-${fileId}`;
        let expectedBytes: number | undefined;
        try {
          const infoRes = await http.fetchText(`https://pixeldrain.com/api/file/${fileId}/info`, {
            Accept: 'application/json',
            'User-Agent': BROWSER_USER_AGENT,
          });
          if (infoRes.status >= 200 && infoRes.status < 300 && infoRes.text) {
            const info = JSON.parse(infoRes.text) as {success?: boolean; name?: string; size?: number};
            if (info?.name) suggestedName = sanitizeSuggestedFilename(String(info.name), suggestedName);
            if (typeof info?.size === 'number' && info.size > 0) expectedBytes = info.size;
          }
        } catch {
          // Proceed with direct download endpoint
        }
        return {
          url: `https://pixeldrain.com/api/file/${fileId}?download`,
          suggestedName,
          expectedBytes,
          headers: {Referer: 'https://pixeldrain.com/'},
        };
      }
    }

    // 7. Gofile (gofile.io/d/<id> via public guest account + contents API)
    if (phost === 'gofile.io' && http.postJson) {
      const gm = pu.pathname.match(/\/d\/([A-Za-z0-9_-]{4,32})/i);
      const contentId = gm?.[1];
      if (contentId) {
        try {
          const accRes = await http.postJson(
            'https://api.gofile.io/accounts',
            {},
            {Accept: 'application/json', 'User-Agent': BROWSER_USER_AGENT}
          );
          if (accRes.status >= 200 && accRes.status < 300 && accRes.text) {
            const accJson = JSON.parse(accRes.text) as {status?: string; data?: {token?: string}};
            const token = accJson?.data?.token;
            if (token) {
              const cRes = await http.fetchText(
                `https://api.gofile.io/contents/${encodeURIComponent(contentId)}?wt=4fd6sg89d7s6`,
                {
                  Authorization: `Bearer ${token}`,
                  Accept: 'application/json',
                  'User-Agent': BROWSER_USER_AGENT,
                  Origin: 'https://gofile.io',
                  Referer: 'https://gofile.io/',
                }
              );
              if (cRes.status >= 200 && cRes.status < 300 && cRes.text) {
                const cJson = JSON.parse(cRes.text) as {
                  status?: string;
                  data?: {
                    children?: Record<string, {type?: string; name?: string; size?: number; link?: string}>;
                  };
                };
                const children = Object.values(cJson?.data?.children || {}).filter(
                  (c) => c && c.type === 'file' && typeof c.link === 'string' && /^https?:\/\//i.test(c.link)
                );
                children.sort((a, b) => (Number(b.size) || 0) - (Number(a.size) || 0));
                const best = children[0];
                if (best?.link) {
                  return {
                    url: best.link,
                    suggestedName: best.name ? sanitizeSuggestedFilename(best.name, `gofile-${contentId}`) : `gofile-${contentId}`,
                    expectedBytes: Number(best.size) || undefined,
                    headers: {
                      Authorization: `Bearer ${token}`,
                      Cookie: `accountToken=${token}`,
                      Referer: 'https://gofile.io/',
                    },
                  };
                }
              }
            }
          }
        } catch {
          // Fall through to generic resolver
        }
      }
    }

    // 8. MediaFire (mediafire.com / mfi.re direct link & data-scrambled-url base64 extractor)
    if (phost === 'mediafire.com' || phost.endsWith('.mediafire.com') || phost === 'mfi.re') {
      try {
        const mfRes = await http.fetchText(normalizedUrl, {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml',
        });
        if (mfRes.text) {
          if (looksLikeCloudflareChallenge(mfRes.text)) {
            return {url: normalizedUrl, isCloudflareBlocked: true};
          }
          let directUrl = '';
          const scrambledMatch =
            mfRes.text.match(/id=["']downloadButton["'][^>]+data-scrambled-url=["']([^"']+)["']/i) ||
            mfRes.text.match(/data-scrambled-url=["']([^"']+)["'][^>]+id=["']downloadButton["']/i);
          if (scrambledMatch?.[1]) {
            try {
              const decoded = atob(scrambledMatch[1].trim());
              if (/^https?:\/\//i.test(decoded)) directUrl = decoded;
            } catch {
              // ignore invalid base64
            }
          }
          if (!directUrl) {
            const hrefMatch =
              mfRes.text.match(/<a[^>]+id=["']downloadButton["'][^>]+href=["'](https?:\/\/[^"']+)["']/i) ||
              mfRes.text.match(/<a[^>]+href=["'](https?:\/\/download\d+\.mediafire\.com\/[^"']+)["']/i) ||
              mfRes.text.match(/(https?:\/\/download\d+\.mediafire\.com\/[^\s"'<>\\]+)/i);
            if (hrefMatch?.[1]) directUrl = unescapeJsonString(hrefMatch[1]);
          }
          if (directUrl && /^https?:\/\//i.test(directUrl)) {
            const rawTail = decodeURIComponent(directUrl.split('?')[0].split('/').pop() || '');
            return {
              url: directUrl,
              suggestedName: rawTail ? sanitizeSuggestedFilename(rawTail, 'mediafire-file') : undefined,
              headers: {Referer: mfRes.finalUrl || normalizedUrl},
            };
          }
        }
      } catch {
        // Fall through
      }
    }

    // 9. Yandex Disk (disk.yandex.* / yadi.sk public resource API)
    if (phost === 'yadi.sk' || phost.startsWith('disk.yandex.')) {
      try {
        const apiUrl = `https://cloud-api.yandex.net/v1/disk/public/resources?public_key=${encodeURIComponent(normalizedUrl)}`;
        const yRes = await http.fetchText(apiUrl, {
          Accept: 'application/json',
          'User-Agent': BROWSER_USER_AGENT,
        });
        if (yRes.status >= 200 && yRes.status < 300 && yRes.text) {
          const yJson = JSON.parse(yRes.text) as {file?: string; name?: string; size?: number; preview?: string};
          const targetFile = mode === 'thumbnail' && yJson.preview ? yJson.preview : yJson.file;
          if (targetFile && /^https?:\/\//i.test(targetFile)) {
            return {
              url: targetFile,
              suggestedName: yJson.name ? sanitizeSuggestedFilename(yJson.name, 'yandex-file') : undefined,
              expectedBytes: typeof yJson.size === 'number' && yJson.size > 0 ? yJson.size : undefined,
            };
          }
        }
      } catch {
        // Fall through
      }
    }

    // 10. Buzzheavier (buzzheavier.com / bzzhr.co HTMX /download redirect)
    if (phost === 'buzzheavier.com' || phost.endsWith('.buzzheavier.com') || phost === 'bzzhr.co') {
      try {
        const cleanPage = `${pu.origin}${pu.pathname}`.replace(/\/+$/, '');
        const dlProbeUrl = cleanPage.endsWith('/download') ? cleanPage : `${cleanPage}/download`;
        const bzRes = await http.fetchText(dlProbeUrl, {
          'Hx-Request': 'true',
          'Hx-Current-Url': cleanPage,
          Referer: cleanPage,
          'User-Agent': BROWSER_USER_AGENT,
        });
        const hxRedir = bzRes.headers?.['hx-redirect'] || bzRes.headers?.location || '';
        let resolvedLink = hxRedir.trim();
        if (!resolvedLink && bzRes.finalUrl && bzRes.finalUrl !== dlProbeUrl && !bzRes.finalUrl.endsWith('/download')) {
          resolvedLink = bzRes.finalUrl;
        }
        if (!resolvedLink && bzRes.text) {
          const hrefM = bzRes.text.match(/href=["'](https?:\/\/[^"']+\/dl\/[^"']+|https?:\/\/[^"']+\?[^"']*download[^"']*)["']/i);
          if (hrefM?.[1]) resolvedLink = unescapeJsonString(hrefM[1]);
        }
        if (resolvedLink) {
          const absUrl = new URL(resolvedLink, cleanPage).toString();
          if (/^https?:\/\//i.test(absUrl)) {
            const rawTail = decodeURIComponent(absUrl.split('?')[0].split('/').pop() || '');
            return {
              url: absUrl,
              suggestedName: rawTail && rawTail.includes('.') ? sanitizeSuggestedFilename(rawTail) : undefined,
              headers: {Referer: cleanPage},
            };
          }
        }
      } catch {
        // Fall through
      }
    }

    // Extended Cloud Resolvers (togglable via Experimental > Link Downloader > Tools)
    if (options?.enableExtraCloudResolvers !== false) {
      // 11. Google Drive (drive.google.com / drive.usercontent.google.com — safe /view filename lookup + confirm=t direct URL)
      if (phost === 'drive.google.com' || phost === 'drive.usercontent.google.com') {
        const fileMatch = pu.pathname.match(/\/file\/d\/([A-Za-z0-9_-]{10,80})/i);
        const fileId = fileMatch?.[1] || pu.searchParams.get('id');
        if (fileId && /^[A-Za-z0-9_-]{10,80}$/.test(fileId)) {
          if (mode === 'thumbnail') {
            return {
              url: `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`,
              suggestedName: `gdrive-${fileId}.jpg`,
            };
          }
          let suggestedName = `gdrive-${fileId}`;
          try {
            // Fetch only the lightweight HTML viewer page (never buffers large binary payloads)
            const viewRes = await http.fetchText(`https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`, {
              'User-Agent': BROWSER_USER_AGENT,
              Accept: 'text/html,application/xhtml+xml',
            });
            if (viewRes.text) {
              const ogTitle = extractMetaTag(viewRes.text, ['og:title']);
              const cleanTitle = ogTitle?.replace(/\s*-\s*Google Drive$/i, '').trim();
              if (cleanTitle && cleanTitle !== 'Google Drive') {
                suggestedName = sanitizeSuggestedFilename(cleanTitle, suggestedName);
              }
            }
          } catch {
            // Continue with direct usercontent download URL
          }
          return {
            url: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`,
            suggestedName,
          };
        }
      }

      // 12. Dropbox (dropbox.com /scl/fi/... or /s/... -> dl=1 + clean filename)
      if (phost === 'dropbox.com' || phost.endsWith('.dropbox.com')) {
        const directU = new URL(normalizedUrl);
        directU.searchParams.delete('dl');
        directU.searchParams.set('dl', '1');
        const rawTail = decodeURIComponent(directU.pathname.split('/').filter(Boolean).pop() || '');
        return {
          url: directU.toString(),
          suggestedName: rawTail && rawTail.includes('.') ? sanitizeSuggestedFilename(rawTail) : undefined,
        };
      }

      // 13. Krakenfiles (krakenfiles.com/view/... -> token form POST -> direct CDN link)
      if (phost === 'krakenfiles.com' || phost.endsWith('.krakenfiles.com')) {
        try {
          const kfRes = await http.fetchText(normalizedUrl, {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'text/html,application/xhtml+xml',
          });
          if (kfRes.text) {
            if (looksLikeCloudflareChallenge(kfRes.text)) {
              return {url: normalizedUrl, isCloudflareBlocked: true};
            }
            const nameMatch = kfRes.text.match(/<span[^>]+class=["'][^"']*coin-name[^"']*["'][^>]*>([^<]+)</i);
            const rawName = (nameMatch?.[1] || extractMetaTag(kfRes.text, ['og:title']) || '').trim();
            const suggestedName = rawName ? sanitizeSuggestedFilename(rawName, 'kraken-file') : undefined;
            const actionMatch =
              kfRes.text.match(/<form[^>]+id=["']dl-form["'][^>]+action=["']([^"']+)["']/i) ||
              kfRes.text.match(/action=["']([^"']*\/download\/[^"']+)["']/i);
            const tokenMatch =
              kfRes.text.match(/<input[^>]+name=["']token["'][^>]+value=["']([^"']+)["']/i) ||
              kfRes.text.match(/<input[^>]+value=["']([^"']+)["'][^>]+name=["']token["']/i);
            if (actionMatch?.[1] && tokenMatch?.[1] && http.postForm) {
              const postUrl = new URL(actionMatch[1].replace(/&amp;/g, '&'), kfRes.finalUrl || normalizedUrl).toString();
              const postRes = await http.postForm(
                postUrl,
                {token: tokenMatch[1].trim()},
                {
                  Referer: kfRes.finalUrl || normalizedUrl,
                  Origin: 'https://krakenfiles.com',
                  'X-Requested-With': 'XMLHttpRequest',
                  Accept: 'application/json',
                  'User-Agent': BROWSER_USER_AGENT,
                }
              );
              if (postRes.status >= 200 && postRes.status < 300 && postRes.text) {
                const postJson = JSON.parse(postRes.text) as {status?: string; url?: string};
                if (postJson.url && /^https?:\/\//i.test(postJson.url)) {
                  return {
                    url: postJson.url,
                    suggestedName,
                    headers: {Referer: kfRes.finalUrl || normalizedUrl},
                  };
                }
              }
            }
          }
        } catch {
          // Fall through
        }
      }

      // 14. 1fichier (1fichier.com/?... -> adz hidden token submit -> direct CDN link)
      if (phost === '1fichier.com' || phost.endsWith('.1fichier.com')) {
        try {
          const fRes = await http.fetchText(normalizedUrl, {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'text/html,application/xhtml+xml',
          });
          if (fRes.text) {
            if (looksLikeCloudflareChallenge(fRes.text)) {
              return {url: normalizedUrl, isCloudflareBlocked: true};
            }
            const nameMatch = fRes.text.match(/<td[^>]+class=["']normal["'][^>]*>\s*([^<\r\n]+?)\s*<\/td>/i);
            const suggestedName = nameMatch?.[1]
              ? sanitizeSuggestedFilename(nameMatch[1].trim(), '1fichier-file')
              : undefined;
            const directMatch = fRes.text.match(/href=["'](https?:\/\/[a-z0-9.-]+\.1fichier\.com\/[A-Za-z0-9_-]{8,})["']/i);
            if (directMatch?.[1]) {
              return {
                url: directMatch[1],
                suggestedName,
                headers: {Referer: normalizedUrl},
              };
            }
            const adzMatch =
              fRes.text.match(/<input[^>]+name=["']adz["'][^>]+value=["']([^"']+)["']/i) ||
              fRes.text.match(/<input[^>]+value=["']([^"']+)["'][^>]+name=["']adz["']/i);
            if (adzMatch?.[1] && http.postForm) {
              const postRes = await http.postForm(
                fRes.finalUrl || normalizedUrl,
                {adz: adzMatch[1].trim()},
                {
                  Referer: fRes.finalUrl || normalizedUrl,
                  Origin: 'https://1fichier.com',
                  'User-Agent': BROWSER_USER_AGENT,
                }
              );
              if (postRes.text) {
                const postLink = postRes.text.match(
                  /href=["'](https?:\/\/[a-z0-9.-]+\.1fichier\.com\/[A-Za-z0-9_-]{8,})["']/i
                );
                if (postLink?.[1]) {
                  return {
                    url: postLink[1],
                    suggestedName,
                    headers: {Referer: normalizedUrl},
                  };
                }
              }
            }
          }
        } catch {
          // Fall through
        }
      }

      // 15. Qiwi.gg (qiwi.gg/file/<slug> -> spyderrock CDN / download anchor extractor)
      if (phost === 'qiwi.gg' || phost.endsWith('.qiwi.gg')) {
        try {
          const qRes = await http.fetchText(normalizedUrl, {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: 'text/html,application/xhtml+xml',
          });
          if (qRes.text) {
            if (looksLikeCloudflareChallenge(qRes.text)) {
              return {url: normalizedUrl, isCloudflareBlocked: true};
            }
            const h1Match = qRes.text.match(/<h1[^>]*>([^<]+)<\/h1>/i);
            const rawName = (h1Match?.[1] || extractMetaTag(qRes.text, ['og:title']) || '').trim();
            const suggestedName = rawName ? sanitizeSuggestedFilename(rawName, 'qiwi-file') : undefined;
            const cdnMatch =
              qRes.text.match(/href=["'](https?:\/\/[^"']*spyderrock\.com\/[^"']+)["']/i) ||
              qRes.text.match(/(https?:\/\/[a-z0-9.-]*spyderrock\.com\/[A-Za-z0-9._-]+)/i) ||
              qRes.text.match(/href=["'](https?:\/\/[^"']+\?[^"']*download[^"']*)["']/i);
            if (cdnMatch?.[1]) {
              return {
                url: unescapeJsonString(cdnMatch[1]),
                suggestedName,
                headers: {Referer: qRes.finalUrl || normalizedUrl},
              };
            }
          }
        } catch {
          // Fall through
        }
      }

      // 16. Workupload (workupload.com/file/<id> -> API getDownloadServer/<id>)
      if (phost === 'workupload.com' || phost.endsWith('.workupload.com')) {
        const wm = pu.pathname.match(/\/(?:file|start)\/([A-Za-z0-9_-]{5,32})/i);
        const fileId = wm?.[1];
        if (fileId) {
          try {
            const pageUrl = `https://workupload.com/file/${encodeURIComponent(fileId)}`;
            const wRes = await http.fetchText(pageUrl, {
              'User-Agent': BROWSER_USER_AGENT,
              Accept: 'text/html,application/xhtml+xml',
            });
            const cookieHeader = wRes.headers?.['set-cookie']
              ? wRes.headers['set-cookie']
                  .split(/,(?=[^;]+=[^;]+)/)
                  .map((c) => c.split(';')[0].trim())
                  .filter(Boolean)
                  .join('; ')
              : '';
            let suggestedName: string | undefined;
            if (wRes.text) {
              const titleMatch =
                wRes.text.match(/class=["'][^"']*fileName[^"']*["'][^>]*>([^<]+)</i) ||
                wRes.text.match(/<h1[^>]*>([^<]+)<\/h1>/i);
              if (titleMatch?.[1]) {
                suggestedName = sanitizeSuggestedFilename(titleMatch[1].trim(), `workupload-${fileId}`);
              }
            }
            const apiRes = await http.fetchText(
              `https://workupload.com/api/file/getDownloadServer/${encodeURIComponent(fileId)}`,
              {
                'User-Agent': BROWSER_USER_AGENT,
                Accept: 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
                Referer: pageUrl,
                ...(cookieHeader ? {Cookie: cookieHeader} : {}),
              }
            );
            if (apiRes.status >= 200 && apiRes.status < 300 && apiRes.text) {
              const apiJson = JSON.parse(apiRes.text) as {
                success?: boolean;
                data?: {url?: string};
              };
              if (apiJson.success && apiJson.data?.url && /^https?:\/\//i.test(apiJson.data.url)) {
                return {
                  url: apiJson.data.url,
                  suggestedName,
                  headers: {
                    Referer: pageUrl,
                    ...(cookieHeader ? {Cookie: cookieHeader} : {}),
                  },
                };
              }
            }
          } catch {
            // Fall through
          }
        }
      }
    }
  } catch {
    // Keep fallthrough safe
  }

  return null;
}
