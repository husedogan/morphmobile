import 'dotenv/config';
import {GoogleGenAI, ThinkingLevel, Type} from '@google/genai';
import {execFile, spawn} from 'child_process';
import crypto from 'crypto';
import dns from 'dns/promises';
import express from 'express';
import fs from 'fs';
import http from 'http';
import https from 'https';
import net from 'net';
import os from 'os';
import path from 'path';
import {Readable, Transform} from 'stream';
import tls from 'tls';
import {fileURLToPath} from 'url';
import {
  BROWSER_USER_AGENT,
  DebridConfig,
  HttpJsonFetcher,
  extractYouTubeId,
  isInstagramUrl,
  isSocialPlatformUrl,
  resolveMediaFromHtml,
  resolveMediaFromHtmlWithIframes,
  resolvePlatformMedia,
  rewriteCloudDirectUrl,
  verifyDebridAccount,
} from './src/engine/mediaUrlResolver';

let cachedSystemFfmpeg: Promise<boolean> | null = null;
function hasSystemFfmpeg(): Promise<boolean> {
  if (!cachedSystemFfmpeg) {
    cachedSystemFfmpeg = new Promise((resolve) => {
      execFile('ffmpeg', ['-version'], {timeout: 3000}, (err) => {
        resolve(!err);
      });
    });
  }
  return cachedSystemFfmpeg;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

export interface ProbeMediaHandlerDeps {
  parseExternalHttpUrl: (rawInput: string, rewriteCloud?: boolean) => URL | null;
  safeFetch: (rawUrl: string, init?: RequestInit, maxRedirects?: number) => Promise<Response>;
  readTextWithLimit: (res: Response, maxBytes?: number) => Promise<string>;
  browserUserAgent?: string;
}

export function createProbeMediaHandler(deps: ProbeMediaHandlerDeps): express.RequestHandler {
  const {parseExternalHttpUrl, safeFetch, readTextWithLimit, browserUserAgent = BROWSER_USER_AGENT} = deps;
  return async (req, res) => {
    const rawUrl = String(req.body?.url || '').trim();
    const parsed = parseExternalHttpUrl(rawUrl, true);
    if (!parsed) {
      res.status(400).json({ok: false, detail: 'Invalid or blocked URL'});
      return;
    }
    const cleanHdr = (v: unknown, max = 1024) =>
      typeof v === 'string' ? v.replace(/[\r\n\0]+/g, ' ').trim().slice(0, max) : '';

    const hdrs: Record<string, string> = {
      'User-Agent': cleanHdr(req.body?.userAgent, 512) || browserUserAgent,
      Accept: '*/*',
    };
    const ref = cleanHdr(req.body?.referer, 2048);
    const origin = cleanHdr(req.body?.origin, 512);
    const cookie = cleanHdr(req.body?.cookie, 4096);
    if (ref && /^https?:\/\//i.test(ref)) hdrs.Referer = ref;
    if (origin && /^https?:\/\//i.test(origin)) hdrs.Origin = origin;
    if (cookie) hdrs.Cookie = cookie;

    try {
      const looksHlsByUrl = /\.m3u8(?:[?#&]|$)|\/hls2?\/|playlist|master\.txt|chunklist/i.test(parsed.toString());
      const probeRes = await safeFetch(parsed.toString(), {
        method: 'GET',
        headers: looksHlsByUrl ? hdrs : {...hdrs, Range: 'bytes=0-1023'},
        signal: AbortSignal.timeout(12_000),
      });
      const ct = (probeRes.headers.get('content-type') || 'application/octet-stream')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const finalUrl = probeRes.url || parsed.toString();

      if (!probeRes.ok && probeRes.status !== 206) {
        await probeRes.body?.cancel().catch(() => {});
        res.json({ok: false, status: probeRes.status, contentType: ct});
        return;
      }

      const isHtml = ct.includes('text/html') || ct.includes('application/xhtml');
      let sizeBytes = 0;
      let acceptRanges = false;
      const cr = probeRes.headers.get('content-range') || '';
      const crMatch = cr.match(/^bytes\s+\d+-\d+\/(\d+)$/i);
      if (probeRes.status === 206 && crMatch?.[1]) {
        sizeBytes = Number(crMatch[1]) || 0;
        acceptRanges = sizeBytes > 0;
      } else {
        sizeBytes = Number(probeRes.headers.get('content-length') || 0) || 0;
        acceptRanges = false;
      }

      const isHlsCt = ct.includes('mpegurl') || looksHlsByUrl || ct.includes('text/plain');
      let isHls = ct.includes('mpegurl');
      let durationSec = 0;
      const variants: Array<{
        label: string;
        url: string;
        audioUrl?: string;
        bandwidth?: number;
        resolution?: string;
      }> = [];

      if (!isHtml && isHlsCt) {
        const text = await readTextWithLimit(probeRes, 256_000);
        if (text.trimStart().startsWith('#EXTM3U')) {
          isHls = true;
          const lines = text.split(/\r?\n/);
          const audioGroups = new Map<string, string>();
          const preferredAudioGroups = new Set<string>();
          let defaultAudioUrl = '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('#EXT-X-MEDIA') || !/TYPE=AUDIO/i.test(line)) continue;
            const uriMatch = line.match(/URI="([^"]+)"/i);
            const grpMatch = line.match(/GROUP-ID="([^"]+)"/i);
            if (!uriMatch?.[1]) continue;
            try {
              const absAudio = new URL(uriMatch[1], finalUrl).toString();
              const grpId = grpMatch?.[1] || '';
              const isDef = /DEFAULT=YES/i.test(line) || /AUTOSELECT=YES/i.test(line);
              if (grpId) {
                if (!audioGroups.has(grpId) || (isDef && !preferredAudioGroups.has(grpId))) {
                  audioGroups.set(grpId, absAudio);
                  if (isDef) preferredAudioGroups.add(grpId);
                }
              }
              if (!defaultAudioUrl || isDef) defaultAudioUrl = absAudio;
            } catch {
              // ignore bad audio uri
            }
          }

          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (line.startsWith('#EXTINF:')) {
              const sec = parseFloat(line.slice(8).split(',')[0]);
              if (Number.isFinite(sec) && sec > 0) durationSec += sec;
            } else if (line.startsWith('#EXT-X-STREAM-INF:')) {
              const bwMatch = line.match(/BANDWIDTH=(\d+)/i);
              const resMatch = line.match(/RESOLUTION=(\d+x\d+)/i);
              const audGrpMatch = line.match(/AUDIO="([^"]+)"/i);
              let nextUrlLine = '';
              for (let j = i + 1; j < lines.length; j++) {
                const candidate = lines[j].trim();
                if (!candidate) continue;
                if (candidate.startsWith('#EXT-X-STREAM-INF')) break;
                if (!candidate.startsWith('#')) {
                  nextUrlLine = candidate;
                  break;
                }
              }
              if (nextUrlLine) {
                try {
                  const absVariant = new URL(nextUrlLine, finalUrl).toString();
                  const height = resMatch?.[1] ? resMatch[1].split('x')[1] : '';
                  const bw = bwMatch?.[1] ? Number(bwMatch[1]) : undefined;
                  const label = height
                    ? `${height}p`
                    : bw
                      ? `${Math.round(bw / 1000)} kbps`
                      : `Akış ${variants.length + 1}`;
                  const matchedAudio =
                    (audGrpMatch?.[1] ? audioGroups.get(audGrpMatch[1]) : undefined) ||
                    defaultAudioUrl ||
                    undefined;
                  if (!variants.some((v) => v.url === absVariant)) {
                    variants.push({
                      label,
                      url: absVariant,
                      audioUrl: matchedAudio,
                      bandwidth: bw,
                      resolution: resMatch?.[1],
                    });
                  }
                } catch {
                  // ignore bad variant url
                }
              }
            }
          }
          variants.sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0));
          const labelCounts = new Map<string, number>();
          for (const v of variants) {
            labelCounts.set(v.label, (labelCounts.get(v.label) || 0) + 1);
          }
          for (const v of variants) {
            if ((labelCounts.get(v.label) || 0) > 1 && v.bandwidth) {
              v.label = `${v.label} · ${(v.bandwidth / 1_000_000).toFixed(1)} Mbps`;
            }
          }
          // Probe top variant playlist for real duration & estimated total size when master playlist has no #EXTINF
          if (durationSec === 0 && variants.length > 0) {
            try {
              const topVariantUrl = parseExternalHttpUrl(variants[0].url, true);
              if (topVariantUrl) {
                const subRes = await safeFetch(topVariantUrl.toString(), {
                  method: 'GET',
                  headers: hdrs,
                  signal: AbortSignal.timeout(5_500),
                });
                if (subRes.ok) {
                  const subText = await readTextWithLimit(subRes, 256_000);
                  for (const subRaw of subText.split(/\r?\n/)) {
                    const subLine = subRaw.trim();
                    if (subLine.startsWith('#EXTINF:')) {
                      const sec = parseFloat(subLine.slice(8).split(',')[0]);
                      if (Number.isFinite(sec) && sec > 0) durationSec += sec;
                    }
                  }
                  if (durationSec > 0 && variants[0].bandwidth && variants[0].bandwidth > 0) {
                    sizeBytes = Math.round((variants[0].bandwidth * durationSec) / 8);
                  }
                } else {
                  await subRes.body?.cancel().catch(() => {});
                }
              }
            } catch {
              // Variant duration probe is best-effort
            }
          }
        }
      } else {
        await probeRes.body?.cancel().catch(() => {});
      }

      res.json({
        ok: true,
        finalUrl,
        contentType: ct,
        sizeBytes,
        acceptRanges: !isHtml && acceptRanges,
        isHtml,
        isHls,
        durationSec: Math.round(durationSec),
        variants: variants.slice(0, 8),
      });
    } catch (error) {
      res.json({
        ok: false,
        detail: error instanceof Error ? error.message : 'Probe failed',
      });
    }
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  const trustProxyHops = Math.max(0, Number.parseInt(process.env.TRUST_PROXY || '0', 10) || 0);
  app.set('trust proxy', trustProxyHops);
  const getClientIp = (req: express.Request): string => {
    if (trustProxyHops === 0) {
      return req.socket.remoteAddress || 'unknown';
    }
    return req.ip || req.socket.remoteAddress || 'unknown';
  };
  const configuredApiToken = process.env.MORPH_API_TOKEN?.trim() || '';
  const httpServer = http.createServer(app);
  // Disable Node's default 5-minute requestTimeout so 2-hour video streams never get terminated mid-download
  httpServer.requestTimeout = 0;
  httpServer.headersTimeout = 120_000;

  // Baseline security headers (omitting X-Frame-Options so embedded preview frames keep working)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(), payment=()');
    next();
  });

  // Protect mutating /api/* routes against cross-site request forgery while allowing same-origin & Capacitor Android origins
  const isTrustedApiOrigin = (req: express.Request): boolean => {
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
      const originUrl = new URL(origin);
      const originHost = originUrl.host.toLowerCase();
      const originHostname = originUrl.hostname.toLowerCase();
      const originNormalized = originUrl.origin.toLowerCase();
      if (
        origin === 'capacitor://localhost' ||
        origin === 'https://localhost' ||
        origin === 'http://localhost' ||
        originHostname === 'localhost' ||
        originHostname === '127.0.0.1'
      ) {
        return true;
      }
      const configuredAppUrl = process.env.APP_URL?.trim();
      if (configuredAppUrl) {
        try {
          if (new URL(configuredAppUrl).host.toLowerCase() === originHost) return true;
        } catch {
          // Ignore malformed APP_URL
        }
      }
      const allowedOriginsRaw = process.env.MORPH_ALLOWED_ORIGINS?.trim();
      if (allowedOriginsRaw) {
        for (const rawEntry of allowedOriginsRaw.split(',')) {
          const entry = rawEntry.trim();
          if (!entry) continue;
          if (entry.includes('://')) {
            try {
              if (new URL(entry).origin.toLowerCase() === originNormalized) return true;
            } catch {
              // Ignore malformed origin entry
            }
          } else {
            const entryLower = entry.toLowerCase();
            if (entryLower === originHost || entryLower === originHostname) return true;
          }
        }
      }
      return false;
    } catch {
      return false;
    }
  };

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const trusted = isTrustedApiOrigin(req);

    if (origin && trusted) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Morph-Token');
    }

    if (req.method === 'OPTIONS') {
      if (!trusted) {
        res.status(403).json({detail: 'Yetkisiz kaynak (Origin) isteği reddedildi.'});
        return;
      }
      res.status(204).end();
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      if (!trusted) {
        res.status(403).json({detail: 'Yetkisiz kaynak (Origin) isteği reddedildi.'});
        return;
      }
    }

    if (configuredApiToken && req.path !== '/ping') {
      const providedToken = req.header('x-morph-token')?.trim() || '';
      const providedBuf = Buffer.from(providedToken, 'utf8');
      const expectedBuf = Buffer.from(configuredApiToken, 'utf8');
      const tokenMatches =
        providedBuf.length === expectedBuf.length && crypto.timingSafeEqual(providedBuf, expectedBuf);
      if (!tokenMatches) {
        res.status(401).json({detail: 'Yetkisiz API erişimi (geçersiz veya eksik X-Morph-Token).'});
        return;
      }
    }
    next();
  });

  // Lightweight bounded sliding-window rate limiter per IP for public / AI / proxy routes
  const createApiRateLimiter = (
    bucketName: string,
    maxRequests: number,
    windowMs: number
  ): express.RequestHandler => {
    const store = new Map<string, {count: number; resetAt: number}>();
    return (req, res, next) => {
      const now = Date.now();
      if (store.size > 2000) {
        for (const [k, v] of store.entries()) {
          if (now > v.resetAt) store.delete(k);
        }
        if (store.size > 2000) {
          for (const k of store.keys()) {
            store.delete(k);
            if (store.size <= 2000) break;
          }
        }
      }
      const key = `${bucketName}:${getClientIp(req)}`;
      const existing = store.get(key);
      if (!existing || now > existing.resetAt) {
        store.delete(key);
        store.set(key, {count: 1, resetAt: now + windowMs});
        next();
        return;
      }
      if (existing.count >= maxRequests) {
        const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
        res.setHeader('Retry-After', String(retrySec));
        res.status(429).json({
          detail: `Çok fazla istek gönderildi. Lütfen ${retrySec} saniye sonra tekrar deneyin.`,
        });
        return;
      }
      existing.count += 1;
      store.delete(key);
      store.set(key, existing);
      next();
    };
  };

  const proxyApiLimiter = createApiRateLimiter('proxy', 45, 60_000);
  const rangeApiLimiter = createApiRateLimiter('range', 240, 60_000);
  const aiCaptionLimiter = createApiRateLimiter('captions', 20, 5 * 60_000);

  app.get('/api/ping', (_req, res) => {
    res.json({ok: true, authRequired: Boolean(configuredApiToken)});
  });

  const ffmpegPublicDir = path.resolve(__dirname, 'public/ffmpeg');
  const ffmpegCoreDir = path.resolve(__dirname, 'node_modules/@ffmpeg/core/dist/esm');
  const ffmpegMtDir = path.resolve(__dirname, 'node_modules/@ffmpeg/core-mt/dist/esm');
  if (fs.existsSync(ffmpegPublicDir)) {
    app.use('/ffmpeg', express.static(ffmpegPublicDir, {maxAge: '7d'}));
  } else if (fs.existsSync(ffmpegCoreDir)) {
    app.use('/ffmpeg', express.static(ffmpegCoreDir, {maxAge: '7d'}));
  }
  if (!fs.existsSync(ffmpegPublicDir) && fs.existsSync(ffmpegMtDir)) {
    app.use('/ffmpeg', express.static(ffmpegMtDir, {maxAge: '7d'}));
  }

  const isPrivateIp = (ip: string): boolean => {
    const clean = ip.toLowerCase().replace(/^::ffff:/, '');
    if (
      clean === '::1' ||
      clean === '::' ||
      clean.startsWith('fc') ||
      clean.startsWith('fd') ||
      /^fe[89ab]/.test(clean) ||
      clean.startsWith('ff') ||
      clean.startsWith('64:ff9b:')
    ) {
      return true;
    }
    const hexMapped = clean.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMapped && ip.toLowerCase().startsWith('::ffff:')) {
      const hi = parseInt(hexMapped[1], 16);
      const lo = parseInt(hexMapped[2], 16);
      const mappedIpv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateIp(mappedIpv4);
    }
    const ipv4 = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const [a, b, c] = [Number(ipv4[1]), Number(ipv4[2]), Number(ipv4[3])];
      if (a === 10 || a === 127 || a === 0 || a >= 224) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 192 && b === 0 && c === 0) return true;
      if (a === 198 && (b === 18 || b === 19)) return true;
      if (a === 169 && b === 254) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
    }
    return false;
  };

  const isBlockedHost = (hostname: string): boolean => {
    const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h === '0.0.0.0' ||
      h.endsWith('.local') ||
      h.endsWith('.internal') ||
      h === 'metadata.google.internal' ||
      h === '169.254.169.254'
    ) {
      return true;
    }
    if (net.isIP(h)) {
      return isPrivateIp(h);
    }
    return false;
  };

  type PinnedAddress = {address: string; family: 4 | 6};

  const assertSafeUrl = async (urlObj: URL): Promise<PinnedAddress> => {
    if ((urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') || isBlockedHost(urlObj.hostname)) {
      throw new Error('Blocked URL');
    }
    if (urlObj.port) {
      const portNum = Number(urlObj.port);
      const isAllowedPort =
        portNum === 80 ||
        portNum === 443 ||
        (Number.isInteger(portNum) && portNum >= 1024 && portNum <= 65535);
      if (!isAllowedPort) {
        throw new Error('Blocked Port');
      }
    }
    const host = urlObj.hostname.replace(/^\[|\]$/g, '');
    const ipVersion = net.isIP(host);
    if (ipVersion === 4 || ipVersion === 6) {
      if (isPrivateIp(host)) {
        throw new Error('Blocked resolved IP');
      }
      return {address: host, family: ipVersion};
    }
    const records = await dns.lookup(host, {all: true, verbatim: true});
    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
      throw new Error('Blocked resolved IP');
    }
    const first = records[0];
    return {address: first.address, family: first.family === 6 ? 6 : 4};
  };

  const readTextWithLimit = async (res: Response, maxBytes = 5 * 1024 * 1024): Promise<string> => {
    if (!res.body) return '';
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new Error('Response body exceeds limit');
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return new TextDecoder().decode(merged);
  };

  const parseExternalHttpUrl = (rawInput: string, rewriteCloud = false): URL | null => {
    const trimmed = rawInput.trim();
    if (!trimmed) return null;
    // Reject explicit non-http(s) protocols (e.g., file://, ftp://, javascript:, data:)
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
      return null;
    }
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const candidate = new URL(rewriteCloud ? rewriteCloudDirectUrl(withProto) : withProto);
      if (candidate.protocol !== 'http:' && candidate.protocol !== 'https:') return null;
      const host = candidate.hostname.replace(/^\[|\]$/g, '');
      if (!host || isBlockedHost(host)) return null;
      if (!net.isIP(host) && !host.includes('.')) return null;
      return candidate;
    } catch {
      return null;
    }
  };

  const stripCrossOriginAuthHeaders = (
    headers: HeadersInit | undefined,
    crossOrigin: boolean
  ): Record<string, string> | undefined => {
    if (!headers) return undefined;
    const out: Record<string, string> = {};
    if (headers instanceof Headers) {
      headers.forEach((v, k) => {
        out[k] = v;
      });
    } else if (Array.isArray(headers)) {
      for (const [k, v] of headers) {
        out[k] = v;
      }
    } else {
      Object.assign(out, headers);
    }
    if (crossOrigin) {
      for (const key of Object.keys(out)) {
        const lk = key.toLowerCase();
        if (lk === 'authorization' || lk === 'cookie' || lk === 'origin') {
          delete out[key];
        }
      }
    }
    return out;
  };

  const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

  const pinnedFetch = (
    urlObj: URL,
    pinned: PinnedAddress,
    init: RequestInit = {}
  ): Promise<Response> => {
    return new Promise<Response>((resolve, reject) => {
      if (init.signal?.aborted) {
        reject(init.signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
        return;
      }

      const method = (init.method || 'GET').toUpperCase();
      const headersObj: Record<string, string> = {};
      if (init.headers) {
        if (init.headers instanceof Headers) {
          init.headers.forEach((v, k) => {
            headersObj[k] = v;
          });
        } else if (Array.isArray(init.headers)) {
          for (const [k, v] of init.headers) {
            headersObj[k] = v;
          }
        } else {
          Object.assign(headersObj, init.headers);
        }
      }

      const pinnedLookup: net.LookupFunction = (_hostname, options, callback) => {
        if (typeof options === 'object' && options !== null && 'all' in options && options.all) {
          (
            callback as unknown as (
              err: NodeJS.ErrnoException | null,
              addresses: Array<{address: string; family: number}>
            ) => void
          )(null, [{address: pinned.address, family: pinned.family}]);
          return;
        }
        callback(null, pinned.address, pinned.family);
      };

      const isHttps = urlObj.protocol === 'https:';
      const rawHost = urlObj.hostname.replace(/^\[|\]$/g, '');
      const reqOptions: https.RequestOptions = {
        method,
        headers: headersObj,
        agent: false,
        lookup: pinnedLookup,
        signal: init.signal ?? undefined,
        ...(isHttps && !net.isIP(rawHost) ? {servername: rawHost} : {}),
      };

      let settled = false;
      const fail = (err: unknown) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      };

      const req = (isHttps ? https.request : http.request)(urlObj, reqOptions, (res) => {
        if (settled) {
          res.resume();
          return;
        }
        settled = true;
        const status = res.statusCode ?? 500;
        const responseHeaders = new Headers();
        for (let i = 0; i < res.rawHeaders.length; i += 2) {
          const k = res.rawHeaders[i];
          const v = res.rawHeaders[i + 1];
          if (k !== undefined && v !== undefined) {
            try {
              responseHeaders.append(k, v);
            } catch {
              // Ignore malformed header names from non-compliant upstreams
            }
          }
        }

        const hasNoBody = method === 'HEAD' || NULL_BODY_STATUSES.has(status);
        let webBody: ReadableStream<Uint8Array> | null = null;
        if (hasNoBody) {
          res.resume();
        } else {
          if (init.signal) {
            const onAbort = () => {
              if (!res.destroyed) {
                res.destroy(init.signal?.reason instanceof Error ? init.signal.reason : undefined);
              }
            };
            init.signal.addEventListener('abort', onAbort, {once: true});
            const cleanup = () => init.signal?.removeEventListener('abort', onAbort);
            res.once('end', cleanup);
            res.once('close', cleanup);
          }
          webBody = Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>;
        }

        const response = new Response(webBody, {
          status,
          statusText: res.statusMessage || '',
          headers: responseHeaders,
        });
        Object.defineProperty(response, 'url', {
          value: urlObj.toString(),
          configurable: true,
        });
        resolve(response);
      });

      req.on('error', fail);

      const body = init.body;
      if (body == null) {
        req.end();
      } else if (typeof body === 'string' || Buffer.isBuffer(body) || body instanceof Uint8Array) {
        req.end(body);
      } else if (body instanceof ArrayBuffer) {
        req.end(Buffer.from(body));
      } else if (body instanceof URLSearchParams) {
        req.end(body.toString());
      } else if (typeof (body as ReadableStream<Uint8Array>).getReader === 'function') {
        const nodeBody = Readable.fromWeb(
          body as unknown as import('stream/web').ReadableStream
        );
        nodeBody.on('error', (err) => {
          req.destroy(err);
          fail(err);
        });
        nodeBody.pipe(req);
      } else {
        req.end(String(body));
      }
    });
  };

  const safeFetch = async (rawUrl: string, init: RequestInit = {}, maxRedirects = 5): Promise<Response> => {
    let currentUrl = rawUrl;
    const initialOrigin = new URL(rawUrl).origin;
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const parsedUrl = new URL(currentUrl);
      const pinned = await assertSafeUrl(parsedUrl);
      const crossOrigin = hop > 0 && parsedUrl.origin !== initialOrigin;
      const safeHeaders = stripCrossOriginAuthHeaders(init.headers, crossOrigin);
      const res = await pinnedFetch(parsedUrl, pinned, {
        ...init,
        ...(safeHeaders ? {headers: safeHeaders} : {}),
        redirect: 'manual',
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return res;
        await res.body?.cancel().catch(() => {});
        currentUrl = new URL(loc, parsedUrl).toString();
        continue;
      }
      return res;
    }
    throw new Error('Too many redirects');
  };

  const collectLowerHeaders = (headers: Headers): Record<string, string> => {
    const map: Record<string, string> = {};
    headers.forEach((v, k) => {
      map[k.toLowerCase()] = v;
    });
    return map;
  };

  const serverHttpFetcher: HttpJsonFetcher = {
    async fetchText(url: string, headers?: Record<string, string>) {
      const r = await safeFetch(url, {
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: 'text/html,application/json,*/*;q=0.8',
          ...(headers || {}),
        },
        signal: AbortSignal.timeout(12000),
      });
      return {
        status: r.status,
        text: await readTextWithLimit(r),
        finalUrl: r.url || url,
        contentType: (r.headers.get('content-type') || '').toLowerCase(),
        headers: collectLowerHeaders(r.headers),
      };
    },
    async postJson(url: string, body: unknown, headers?: Record<string, string>) {
      const r = await safeFetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(headers || {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      return {
        status: r.status,
        text: await readTextWithLimit(r),
        headers: collectLowerHeaders(r.headers),
      };
    },
    async postForm(url: string, fields: Record<string, string>, headers?: Record<string, string>) {
      const r = await safeFetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          ...(headers || {}),
        },
        body: new URLSearchParams(fields).toString(),
        signal: AbortSignal.timeout(12000),
      });
      return {
        status: r.status,
        text: await readTextWithLimit(r),
        finalUrl: r.url || url,
        headers: collectLowerHeaders(r.headers),
      };
    },
  };

  function pipeWebStreamToResponse(
    webBody: ReadableStream<Uint8Array> | null,
    res: express.Response
  ): void {
    if (!webBody) {
      if (!res.writableEnded) res.end();
      return;
    }
    const nodeStream = Readable.fromWeb(
      webBody as unknown as import('stream/web').ReadableStream
    );
    nodeStream.on('error', () => {
      if (!res.writableEnded) {
        try {
          res.end();
        } catch {
          // ignore closed socket
        }
      }
    });
    res.on('close', () => {
      if (!nodeStream.destroyed) nodeStream.destroy();
    });
    nodeStream.pipe(res);
  }

  // Personal Debrid API key verification (Real-Debrid / AllDebrid — key never logged or cached)
  app.post('/api/debrid-check', proxyApiLimiter, express.json({limit: '16kb'}), async (req, res) => {
    const provider = req.body?.provider;
    if (provider !== 'realdebrid' && provider !== 'alldebrid') {
      res.status(400).json({ok: false, error: 'Desteklenmeyen Debrid sağlayıcısı.'});
      return;
    }
    const rawKey =
      typeof req.body?.apiKey === 'string'
        ? req.body.apiKey.replace(/[\r\n\t\0\s]+/g, '').trim().slice(0, 256)
        : '';
    if (!rawKey) {
      res.status(400).json({ok: false, provider, error: 'Debrid API anahtarı boş olamaz.'});
      return;
    }
    const status = await verifyDebridAccount({provider, apiKey: rawKey}, serverHttpFetcher);
    res.status(status.ok ? 200 : 400).json(status);
  });

  // Built-in social, cloud & direct media link downloader (no external Python server required)
  app.post('/api/download-link', proxyApiLimiter, express.json({limit: '32kb'}), async (req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const streamAbort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) streamAbort.abort();
    });

    const rawUrl = String(req.body?.url || '').trim();
    const mode = String(req.body?.format || 'video').toLowerCase();
    const preferredQuality = String(req.body?.quality || '').trim() || undefined;
    const forceHls = req.body?.forceHls === true || req.body?.forceHls === '1';
    const enableExtraCloudResolvers = req.body?.enableExtraCloudResolvers !== false;
    const reqDebridProvider = req.body?.debrid?.provider;
    const reqDebridKey =
      typeof req.body?.debrid?.apiKey === 'string'
        ? req.body.debrid.apiKey.replace(/[\r\n\t\0\s]+/g, '').trim().slice(0, 256)
        : '';
    const debridConfig: DebridConfig | undefined =
      (reqDebridProvider === 'realdebrid' || reqDebridProvider === 'alldebrid') && reqDebridKey
        ? {provider: reqDebridProvider, apiKey: reqDebridKey}
        : undefined;
    const sanitizeHeaderVal = (val: unknown, maxLen = 1024): string => {
      if (typeof val !== 'string') return '';
      return val.replace(/[\r\n\0]+/g, ' ').trim().slice(0, maxLen);
    };
    const sanitizeHttpHeaderUrl = (val: unknown): string => {
      const cleaned = sanitizeHeaderVal(val, 2048);
      if (!cleaned) return '';
      try {
        const u = new URL(cleaned);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
        return u.toString();
      } catch {
        return '';
      }
    };
    const reqReferer = sanitizeHttpHeaderUrl(req.body?.referer);
    const reqOrigin = sanitizeHttpHeaderUrl(req.body?.origin);
    const reqAudioUrl = sanitizeHttpHeaderUrl(req.body?.audioUrl);
    const reqUa = sanitizeHeaderVal(req.body?.userAgent, 512);
    const reqCookie = sanitizeHeaderVal(req.body?.cookie, 4096);

    if (!rawUrl) {
      res.status(400).json({detail: 'Bağlantı adresi boş olamaz.'});
      return;
    }

    const parsed = parseExternalHttpUrl(rawUrl, enableExtraCloudResolvers);
    if (!parsed) {
      res.status(400).json({detail: 'Geçersiz veya desteklenmeyen bağlantı adresi.'});
      return;
    }

    const normalizedUrl = parsed.toString();
    const rawYtId = extractYouTubeId(normalizedUrl);
    const ytId = rawYtId && /^[A-Za-z0-9_-]{6,20}$/.test(rawYtId) ? rawYtId : null;

    try {
      if (mode === 'thumbnail' && ytId) {
        const maxRes = `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`;
        const hqRes = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
        const imgRes = await safeFetch(maxRes, {signal: streamAbort.signal}).then((r) =>
          r.ok ? r : safeFetch(hqRes, {signal: streamAbort.signal})
        );
        if (imgRes.ok && imgRes.body) {
          res.setHeader('Content-Type', imgRes.headers.get('content-type') || 'image/jpeg');
          res.setHeader('X-Morph-Filename', `youtube-${ytId}-cover.jpg`);
          pipeWebStreamToResponse(imgRes.body, res);
          return;
        }
      }

      const resolvedPlatform = await resolvePlatformMedia(
        normalizedUrl,
        mode,
        serverHttpFetcher,
        preferredQuality,
        {enableExtraCloudResolvers, debrid: debridConfig}
      );
      if (resolvedPlatform?.debridError) {
        res.status(401).json({detail: resolvedPlatform.debridError});
        return;
      }
      if (resolvedPlatform?.isCloudflareBlocked) {
        res.status(422).json({
          detail:
            'Site Cloudflare doğrulama koruması döndürdü. Akış Avcısı (Tarayıcıda Aç & Yakala) ile sayfayı açarak yakalayabilirsiniz.',
        });
        return;
      }
      const isSocial = isSocialPlatformUrl(normalizedUrl);
      const isIg = isInstagramUrl(normalizedUrl);
      const isHtmlOrWebCt = (contentType: string) =>
        contentType.includes('text/html') ||
        contentType.includes('application/xhtml') ||
        contentType.includes('text/css') ||
        contentType.includes('javascript');
      const isNonMediaCt = (contentType: string) =>
        isHtmlOrWebCt(contentType) ||
        contentType.includes('application/json') ||
        contentType.includes('text/plain') ||
        contentType.includes('text/xml') ||
        contentType.includes('application/xml');

      const looksLikeHtmlStub = (bytes: Uint8Array): boolean => {
        const sample = Buffer.from(bytes.slice(0, 256)).toString('utf8').trimStart().toLowerCase();
        return (
          sample.startsWith('<!doctype') ||
          sample.startsWith('<html') ||
          sample.startsWith('<head') ||
          sample.startsWith('<body') ||
          sample.includes('cf-browser-verification') ||
          sample.includes('just a moment')
        );
      };

      const looksLikeTextStub = (bytes: Uint8Array): boolean => {
        if (looksLikeHtmlStub(bytes)) return true;
        const sample = Buffer.from(bytes.slice(0, 256)).toString('utf8').trimStart().toLowerCase();
        return (
          sample.startsWith('<?xml') ||
          sample.startsWith('{"message"') ||
          sample.startsWith('{"status":"fail"') ||
          sample.startsWith('{"require_login"') ||
          sample.startsWith('{"error"')
        );
      };

      const streamValidatedMedia = async (
        mediaResp: globalThis.Response,
        contentType: string,
        filename: string,
        expectedBytes?: number
      ): Promise<boolean> => {
        const lenHeader = mediaResp.headers.get('content-length');
        if (lenHeader === '0' || !mediaResp.body) {
          await mediaResp.body?.cancel().catch(() => {});
          return false;
        }
        const reader = mediaResp.body.getReader();
        const firstRead = await reader.read();
        if (firstRead.done || !firstRead.value || firstRead.value.byteLength === 0) {
          await reader.cancel().catch(() => {});
          try {
            reader.releaseLock();
          } catch {
            // already unlocked after cancel
          }
          return false;
        }
        const firstChunk = firstRead.value;
        const rejectStub =
          looksLikeHtmlStub(firstChunk) ||
          ((isSocial || mode === 'video' || mode === 'audio' || mode === 'thumbnail') &&
            looksLikeTextStub(firstChunk));
        if (rejectStub) {
          await reader.cancel().catch(() => {});
          return false;
        }
        res.setHeader('Content-Type', contentType || 'application/octet-stream');
        if (lenHeader) {
          res.setHeader('Content-Length', lenHeader);
          res.setHeader('X-Morph-Expected-Bytes', lenHeader);
        } else if (expectedBytes) {
          res.setHeader('X-Morph-Expected-Bytes', String(expectedBytes));
        }
        const disp = mediaResp.headers.get('content-disposition');
        if (disp) res.setHeader('Content-Disposition', disp);
        res.setHeader('X-Morph-Filename', encodeURIComponent(filename));

        const writeWithBackpressure = async (chunk: Uint8Array): Promise<boolean> => {
          if (streamAbort.signal.aborted || res.destroyed || res.writableEnded) {
            return false;
          }
          const ok = res.write(Buffer.from(chunk));
          if (!ok && !res.destroyed && !res.writableEnded) {
            await new Promise<void>((resolveDrain) => {
              const onDone = () => {
                res.off('drain', onDone);
                res.off('close', onDone);
                res.off('error', onDone);
                resolveDrain();
              };
              res.once('drain', onDone);
              res.once('close', onDone);
              res.once('error', onDone);
            });
          }
          return !streamAbort.signal.aborted && !res.destroyed && !res.writableEnded;
        };

        try {
          let keepStreaming = await writeWithBackpressure(firstChunk);
          while (keepStreaming) {
            const {done, value} = await reader.read();
            if (done) break;
            if (value) {
              keepStreaming = await writeWithBackpressure(value);
            }
          }
          if (!keepStreaming) {
            await reader.cancel().catch(() => {});
          }
          if (!res.writableEnded && !res.destroyed) {
            res.end();
          }
        } catch (streamErr) {
          if (!res.headersSent) {
            res.status(502).json({detail: 'Medya akışı aktarım sırasında kesildi.'});
          } else if (!res.writableEnded) {
            res.destroy(streamErr instanceof Error ? streamErr : new Error('Upstream stream interrupted'));
          }
        } finally {
          reader.releaseLock();
        }
        return true;
      };

      const buildBlockedSocialDetail = () =>
        isIg
          ? 'Instagram bu bağlantı için doğrudan medya akışını engelledi (giriş veya doğrulama gerekiyor). Yedek indirici olarak Ayarlar > İndirme Motorları bölümünden Cobalt tanımlayabilir ya da çerez profili ekleyebilirsin.'
          : ytId
            ? 'YouTube bu sunucu IP’sinde bot doğrulaması istedi. Web sürümünde Ayarlar → İndirme Motorları bölümünden kendi Cobalt sunucunu ekleyebilir, Kapak Görseli indirebilir ya da Android APK’da NewPipe / yt-dlp motorlarını kullanabilirsin.'
            : 'Bu bağlantıdan doğrudan medya akışı çıkarılamadı. Herkese açık bir video/dosya bağlantısı yapıştır veya yedek indiricileri dene.';

      if (resolvedPlatform?.isBotBlocked) {
        res.status(422).json({detail: buildBlockedSocialDetail()});
        return;
      }

      const initialFetchUrl = resolvedPlatform?.url || normalizedUrl;
      const initialUrlObj = new URL(initialFetchUrl);
      if (
        (initialUrlObj.protocol !== 'http:' && initialUrlObj.protocol !== 'https:') ||
        isBlockedHost(initialUrlObj.hostname)
      ) {
        res.status(400).json({detail: 'Çözümlenen bağlantı adresi geçersiz.'});
        return;
      }

      const mergedUpstreamHeaders: Record<string, string> = {
        'User-Agent': reqUa || BROWSER_USER_AGENT,
        Accept: '*/*',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
        ...(resolvedPlatform?.headers || {}),
      };
      if (reqReferer && !mergedUpstreamHeaders.Referer) mergedUpstreamHeaders.Referer = reqReferer;
      if (reqOrigin && !mergedUpstreamHeaders.Origin) mergedUpstreamHeaders.Origin = reqOrigin;
      if (reqCookie && !mergedUpstreamHeaders.Cookie) mergedUpstreamHeaders.Cookie = reqCookie;

      const isHlsTarget = (targetUrlStr: string, contentType: string): boolean => {
        const lowerCt = (contentType || '').toLowerCase();
        return (
          forceHls ||
          lowerCt.includes('mpegurl') ||
          /\.m3u8(?:[?#]|$)|\/hls2?\/|\/hls_playlist\//i.test(targetUrlStr)
        );
      };

      const sanitizeTrimTime = (raw: unknown): string => {
        const s = typeof raw === 'string' ? raw.trim().replace(/,/g, '.') : '';
        if (!s) return '';
        return /^(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d{1,3})?$|^\d+(?:\.\d{1,3})?$/.test(s) ? s : '';
      };
      const parseTrimTimeSec = (clean: string): number => {
        if (!clean) return -1;
        if (!clean.includes(':')) {
          const n = Number(clean);
          return Number.isFinite(n) && n >= 0 ? n : -1;
        }
        const parts = clean.split(':').map((p) => Number(p));
        if (parts.some((n) => !Number.isFinite(n) || n < 0)) return -1;
        if (parts.length === 2) return parts[0] * 60 + parts[1];
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
        return -1;
      };
      const reqTrimStart = sanitizeTrimTime(req.body?.trimStart);
      const reqTrimEnd = sanitizeTrimTime(req.body?.trimEnd);
      const reqTrimStartSec = parseTrimTimeSec(reqTrimStart);
      const reqTrimEndSec = parseTrimTimeSec(reqTrimEnd);
      const hasOpenEndedServerTrim = reqTrimStartSec > 0 && !reqTrimEnd;
      const hasValidServerTrim =
        (reqTrimStartSec >= 0 && reqTrimEndSec > reqTrimStartSec + 0.1) || hasOpenEndedServerTrim;
      const reqTrimDurSec =
        hasValidServerTrim && !hasOpenEndedServerTrim
          ? Number((reqTrimEndSec - reqTrimStartSec).toFixed(3))
          : 0;

      const tryServerHlsMux = async (
        hlsUrl: string,
        filenameBase: string,
        overrideReferer?: string,
        explicitAudioUrl?: string,
        useAdtsBsf = true,
        outputContainer: 'mp4' | 'webm' = 'mp4'
      ): Promise<boolean> => {
        const parsedHls = parseExternalHttpUrl(hlsUrl, true);
        if (!parsedHls) {
          res.status(400).json({detail: 'Geçersiz HLS adresi.'});
          return true;
        }
        const parsedAudio = explicitAudioUrl ? parseExternalHttpUrl(explicitAudioUrl, true) : null;
        const MAX_HLS_DEPTH = 3;
        const MAX_NESTED_PLAYLISTS = 16;
        const isLikelyPlaylistUri = (u: URL, hintTag: string): boolean => {
          const upperTag = hintTag.toUpperCase();
          if (
            upperTag.startsWith('#EXT-X-STREAM-INF') ||
            upperTag.startsWith('#EXT-X-I-FRAME-STREAM-INF') ||
            upperTag.startsWith('#EXT-X-MEDIA')
          ) {
            return true;
          }
          const lp = u.pathname.toLowerCase();
          return lp.endsWith('.m3u8') || lp.endsWith('.m3u') || lp.includes('m3u8') || lp.includes('playlist');
        };
        const buildUpstreamHeaders = (): Record<string, string> => ({
          'User-Agent': mergedUpstreamHeaders['User-Agent'] || BROWSER_USER_AGENT,
          Accept: '*/*',
          ...(overrideReferer || mergedUpstreamHeaders.Referer
            ? {Referer: overrideReferer || mergedUpstreamHeaders.Referer}
            : {}),
          ...(mergedUpstreamHeaders.Origin ? {Origin: mergedUpstreamHeaders.Origin} : {}),
          ...(mergedUpstreamHeaders.Cookie ? {Cookie: mergedUpstreamHeaders.Cookie} : {}),
        });
        const validateHlsPlaylistUris = async (
          playlistUrl: URL,
          depth = 0,
          visited: Set<string> = new Set(),
          checkedHosts: Set<string> = new Set()
        ): Promise<string> => {
          if (depth > MAX_HLS_DEPTH) {
            throw new Error('Blocked URL: playlist nesting too deep');
          }
          const normalizedKey = playlistUrl.toString();
          if (visited.has(normalizedKey)) return normalizedKey;
          if (visited.size >= MAX_NESTED_PLAYLISTS) {
            throw new Error('Blocked URL: too many nested playlists');
          }
          const lowerPath = playlistUrl.pathname.toLowerCase();
          if (
            depth === 0 &&
            !lowerPath.endsWith('.m3u8') &&
            !lowerPath.endsWith('.m3u') &&
            !lowerPath.includes('m3u8') &&
            !lowerPath.includes('playlist')
          ) {
            return normalizedKey;
          }
          visited.add(normalizedKey);
          const mRes = await safeFetch(normalizedKey, {
            method: 'GET',
            headers: buildUpstreamHeaders(),
            signal: AbortSignal.timeout(8_000),
          });
          const finalManifestUrl = mRes.url || normalizedKey;
          const finalParsed = parseExternalHttpUrl(finalManifestUrl, false);
          if (!finalParsed) {
            await mRes.body?.cancel().catch(() => {});
            throw new Error('Blocked URL');
          }
          const finalHostKey = finalParsed.hostname.toLowerCase();
          if (!checkedHosts.has(finalHostKey)) {
            await assertSafeUrl(finalParsed);
            checkedHosts.add(finalHostKey);
          }
          if (!mRes.ok) {
            await mRes.body?.cancel().catch(() => {});
            return finalParsed.toString();
          }
          const manifestText = await readTextWithLimit(mRes, 512_000);
          if (!manifestText.trimStart().startsWith('#EXTM3U')) {
            return finalParsed.toString();
          }
          const nestedCandidates: URL[] = [];
          const checkCandidateUri = async (rawUri: string, hintTag: string) => {
            const trimmedUri = rawUri.trim();
            if (!trimmedUri) return;
            const resolvedUri = new URL(trimmedUri, finalParsed.toString());
            if (resolvedUri.protocol !== 'http:' && resolvedUri.protocol !== 'https:') {
              throw new Error('Blocked URL');
            }
            const hostKey = resolvedUri.hostname.toLowerCase();
            if (!checkedHosts.has(hostKey)) {
              await assertSafeUrl(resolvedUri);
              checkedHosts.add(hostKey);
            }
            if (isLikelyPlaylistUri(resolvedUri, hintTag)) {
              nestedCandidates.push(resolvedUri);
            }
          };
          let prevTagLine = '';
          for (const rawLine of manifestText.split(/\r?\n/)) {
            const line = rawLine.trim();
            if (!line) continue;
            if (line.startsWith('#')) {
              const uriAttrRe = /URI="([^"]+)"/gi;
              let m: RegExpExecArray | null;
              while ((m = uriAttrRe.exec(line)) !== null) {
                if (m[1]) {
                  await checkCandidateUri(m[1], line);
                }
              }
              prevTagLine = line;
              continue;
            }
            await checkCandidateUri(line, prevTagLine);
            prevTagLine = '';
          }
          for (const nestedUrl of nestedCandidates) {
            await validateHlsPlaylistUris(nestedUrl, depth + 1, visited, checkedHosts);
          }
          return finalParsed.toString();
        };

        let safeHlsInputUrl = parsedHls.toString();
        let safeAudioInputUrl = parsedAudio ? parsedAudio.toString() : '';
        try {
          await assertSafeUrl(parsedHls);
          safeHlsInputUrl = await validateHlsPlaylistUris(parsedHls);
          if (parsedAudio) {
            await assertSafeUrl(parsedAudio);
            safeAudioInputUrl = await validateHlsPlaylistUris(parsedAudio);
          }
        } catch {
          res.status(403).json({detail: 'Engellenen veya güvensiz akış adresi.'});
          return true;
        }
        const ffmpegOk = await hasSystemFfmpeg();
        if (!ffmpegOk) {
          res.status(422).json({
            detail:
              'Bu bağlantı HLS/ayrı akış birleştirme gerektiriyor; sunucuda ffmpeg kurulu olmadığından MP4 birleştirilemedi. Android uygulamasını veya tarayıcı içi dönüştürmeyi kullanın.',
          });
          return true;
        }
        const MAX_SERVER_HLS_BYTES = 150 * 1024 * 1024;
        const isAudioOutput = mode === 'audio';
        const useWebmContainer = !isAudioOutput && outputContainer === 'webm';
        const cleanBase = filenameBase.replace(/\.[^.]+$/, '') || 'morph-hls';
        const cleanName = `${cleanBase}.${isAudioOutput ? 'mp3' : useWebmContainer ? 'webm' : 'mp4'}`;
        const outMime = isAudioOutput ? 'audio/mpeg' : useWebmContainer ? 'video/webm' : 'video/mp4';

        const effRef = overrideReferer || mergedUpstreamHeaders.Referer || '';
        const effOrigin = mergedUpstreamHeaders.Origin || '';
        const effCookie = mergedUpstreamHeaders.Cookie || '';
        const effUa = mergedUpstreamHeaders['User-Agent'] || BROWSER_USER_AGENT;
        const ffmpegHeaderLines: string[] = [];
        if (effRef) ffmpegHeaderLines.push(`Referer: ${effRef}`);
        if (effOrigin) ffmpegHeaderLines.push(`Origin: ${effOrigin}`);
        if (effCookie) ffmpegHeaderLines.push(`Cookie: ${effCookie}`);

        // K-1: Ephemeral DNS-pinned loopback relay so every ffmpeg manifest/key/segment fetch
        // goes through safeFetch() -> assertSafeUrl() -> pinnedFetch() (blocking DNS rebinding & internal IPs).
        const relayToken = crypto.randomBytes(16).toString('hex');
        const relaySockets = new Set<net.Socket>();
        const relayServer = http.createServer((relayReq, relayRes) => {
          void (async () => {
            try {
              const reqUrl = new URL(relayReq.url || '/', 'http://127.0.0.1');
              if (reqUrl.pathname !== `/${relayToken}/r`) {
                relayRes.statusCode = 403;
                relayRes.end('Forbidden');
                return;
              }
              const rawTarget = reqUrl.searchParams.get('u') || '';
              const parsedTarget = parseExternalHttpUrl(rawTarget, false);
              if (!parsedTarget) {
                relayRes.statusCode = 403;
                relayRes.end('Blocked URL');
                return;
              }
              await assertSafeUrl(parsedTarget);
              const fwdHeaders: Record<string, string> = buildUpstreamHeaders();
              const rangeHdr = relayReq.headers.range;
              if (typeof rangeHdr === 'string' && rangeHdr) {
                fwdHeaders.Range = rangeHdr;
              }
              const upstream = await safeFetch(parsedTarget.toString(), {
                method: 'GET',
                headers: fwdHeaders,
                signal: streamAbort.signal,
              });
              const resolvedFinal = parseExternalHttpUrl(upstream.url || parsedTarget.toString(), false);
              if (!resolvedFinal) {
                await upstream.body?.cancel().catch(() => {});
                relayRes.statusCode = 403;
                relayRes.end('Blocked URL');
                return;
              }
              const ct = (upstream.headers.get('content-type') || '').toLowerCase();
              const looksM3u8 =
                ct.includes('mpegurl') ||
                resolvedFinal.pathname.toLowerCase().endsWith('.m3u8') ||
                resolvedFinal.pathname.toLowerCase().endsWith('.m3u');
              if (upstream.ok && looksM3u8) {
                const bodyText = await readTextWithLimit(upstream, 1024 * 1024);
                if (bodyText.trimStart().startsWith('#EXTM3U')) {
                  const relayBase = `http://127.0.0.1:${(relayServer.address() as net.AddressInfo).port}/${relayToken}/r?u=`;
                  const rewriteUri = (rawUri: string): string | null => {
                    try {
                      const resolved = new URL(rawUri.trim(), resolvedFinal.toString());
                      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
                        return null;
                      }
                      return `${relayBase}${encodeURIComponent(resolved.toString())}`;
                    } catch {
                      return null;
                    }
                  };
                  const rewrittenLines = bodyText.split(/\r?\n/).map((rawLine) => {
                    const trimmed = rawLine.trim();
                    if (!trimmed) return rawLine;
                    if (trimmed.startsWith('#')) {
                      return rawLine.replace(/URI="([^"]+)"/gi, (_m, uVal: string) => {
                        const rw = rewriteUri(uVal);
                        return rw ? `URI="${rw}"` : `URI=""`;
                      });
                    }
                    const rw = rewriteUri(trimmed);
                    return rw ?? `# skipped-non-http-uri`;
                  });
                  const outText = rewrittenLines.join('\n');
                  relayRes.statusCode = 200;
                  relayRes.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
                  relayRes.setHeader('Content-Length', String(Buffer.byteLength(outText)));
                  relayRes.end(outText);
                  return;
                }
                relayRes.statusCode = 200;
                relayRes.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
                relayRes.end(bodyText);
                return;
              }
              relayRes.statusCode = upstream.status;
              const passCt = upstream.headers.get('content-type');
              if (passCt) relayRes.setHeader('Content-Type', passCt);
              const passEnc = upstream.headers.get('content-encoding');
              const passLen = upstream.headers.get('content-length');
              // Node fetch auto-decompresses gzip/br bodies, so only forward Content-Length when not content-encoded
              if (passLen && !passEnc) relayRes.setHeader('Content-Length', passLen);
              const passRange = upstream.headers.get('content-range');
              if (passRange) relayRes.setHeader('Content-Range', passRange);
              if (!upstream.body) {
                relayRes.end();
                return;
              }
              const reader = upstream.body.getReader();
              try {
                while (true) {
                  if (relayRes.destroyed || streamAbort.signal.aborted) {
                    await reader.cancel().catch(() => {});
                    break;
                  }
                  const {done, value} = await reader.read();
                  if (done) break;
                  if (value && value.byteLength > 0 && !relayRes.destroyed) {
                    const ok = relayRes.write(Buffer.from(value));
                    if (!ok && !relayRes.destroyed) {
                      await new Promise<void>((rDrain) => {
                        const doneDrain = () => {
                          relayRes.off('drain', doneDrain);
                          relayRes.off('close', doneDrain);
                          rDrain();
                        };
                        relayRes.once('drain', doneDrain);
                        relayRes.once('close', doneDrain);
                      });
                    }
                  }
                }
              } finally {
                try {
                  reader.releaseLock();
                } catch {
                  // ignore
                }
              }
              if (!relayRes.writableEnded && !relayRes.destroyed) relayRes.end();
            } catch {
              if (!relayRes.headersSent) {
                relayRes.statusCode = 403;
                relayRes.end('Blocked');
              } else if (!relayRes.destroyed) {
                relayRes.destroy();
              }
            }
          })();
        });
        relayServer.on('connection', (sock) => {
          relaySockets.add(sock);
          sock.on('close', () => relaySockets.delete(sock));
        });
        await new Promise<void>((resolveListen, rejectListen) => {
          relayServer.once('error', rejectListen);
          relayServer.listen(0, '127.0.0.1', () => {
            relayServer.off('error', rejectListen);
            resolveListen();
          });
        });
        const relayPort = (relayServer.address() as net.AddressInfo).port;
        const wrapRelayUrl = (target: string) =>
          `http://127.0.0.1:${relayPort}/${relayToken}/r?u=${encodeURIComponent(target)}`;
        const closeRelay = () => {
          for (const sock of relaySockets) {
            try {
              sock.destroy();
            } catch {
              // ignore
            }
          }
          relaySockets.clear();
          try {
            relayServer.close();
          } catch {
            // ignore
          }
        };

        const pushInputWithHeaders = (targetArgs: string[], inputUrl: string) => {
          targetArgs.push('-fflags', '+genpts', '-user_agent', effUa);
          if (ffmpegHeaderLines.length > 0) {
            targetArgs.push('-headers', `${ffmpegHeaderLines.join('\r\n')}\r\n`);
          }
          if (hasValidServerTrim && reqTrimStartSec > 0) {
            targetArgs.push('-ss', String(reqTrimStartSec));
          }
          targetArgs.push(
            '-protocol_whitelist',
            'http,https,tcp,tls,crypto',
            '-follow_redirects',
            '0',
            '-i',
            wrapRelayUrl(inputUrl)
          );
        };

        const runFfmpegOnce = (applyAdtsBsf: boolean): Promise<{sentBytes: number; code: number | null; stderr: string}> =>
          new Promise((resolveRun) => {
            const args = ['-y', '-nostdin', '-loglevel', 'error'];
            pushInputWithHeaders(args, safeHlsInputUrl);
            if (safeAudioInputUrl && !isAudioOutput) {
              pushInputWithHeaders(args, safeAudioInputUrl);
              args.push('-map', '0:v:0', '-map', '1:a:0');
            }
            if (hasValidServerTrim && reqTrimDurSec > 0) {
              args.push('-t', String(reqTrimDurSec));
            }

            if (isAudioOutput) {
              args.push('-vn', '-c:a', 'libmp3lame', '-q:a', '2', '-f', 'mp3', 'pipe:1');
            } else if (useWebmContainer) {
              args.push('-c', 'copy', '-avoid_negative_ts', 'make_zero');
              if (parsedAudio) {
                args.push('-shortest');
              }
              args.push('-f', 'webm', 'pipe:1');
            } else {
              args.push('-c', 'copy', '-avoid_negative_ts', 'make_zero');
              if (applyAdtsBsf) {
                args.push('-bsf:a', 'aac_adtstoasc');
              }
              if (parsedAudio) {
                args.push('-shortest');
              }
              args.push('-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov', 'pipe:1');
            }

            const child = spawn('ffmpeg', args, {stdio: ['ignore', 'pipe', 'pipe']});
            let sentBytes = 0;
            let stderrText = '';
            let headersApplied = false;
            const onAbort = () => {
              child.kill('SIGKILL');
            };
            streamAbort.signal.addEventListener('abort', onAbort, {once: true});

            child.stdout.on('data', (chunk: Buffer) => {
              sentBytes += chunk.length;
              if (sentBytes > MAX_SERVER_HLS_BYTES) {
                child.kill('SIGKILL');
                if (!res.headersSent) {
                  res.status(422).json({detail: 'HLS akışı 150 MB sunucu sınırını aştı.'});
                } else {
                  res.destroy();
                }
                return;
              }
              if (!headersApplied && !res.headersSent) {
                headersApplied = true;
                res.setHeader('Content-Type', outMime);
                res.setHeader('X-Morph-Filename', encodeURIComponent(cleanName));
              }
              if (!res.destroyed && !res.writableEnded) {
                const canContinue = res.write(chunk);
                if (!canContinue) {
                  child.stdout.pause();
                  const resumeStdout = () => {
                    res.off('drain', resumeStdout);
                    res.off('close', resumeStdout);
                    if (!child.killed && !child.stdout.destroyed) {
                      child.stdout.resume();
                    }
                  };
                  res.once('drain', resumeStdout);
                  res.once('close', resumeStdout);
                }
              }
            });
            child.stderr.on('data', (d: Buffer) => {
              stderrText += d.toString('utf8');
              if (stderrText.length > 2048) {
                stderrText = stderrText.slice(-2048);
              }
            });
            child.on('error', () => {
              streamAbort.signal.removeEventListener('abort', onAbort);
              resolveRun({sentBytes, code: -1, stderr: stderrText || 'Sunucu ffmpeg akışı birleştiremedi.'});
            });
            child.on('close', (code) => {
              streamAbort.signal.removeEventListener('abort', onAbort);
              resolveRun({sentBytes, code, stderr: stderrText});
            });
          });

        let result: {sentBytes: number; code: number | null; stderr: string};
        try {
          result = await runFfmpegOnce(useAdtsBsf && !isAudioOutput);
          // Retry cleanly without ADTS bitstream filter for fMP4 HLS / non-ADTS audio / silent video streams
          if (result.sentBytes === 0 && result.code !== 0 && useAdtsBsf && !isAudioOutput && !streamAbort.signal.aborted) {
            result = await runFfmpegOnce(false);
          }
        } finally {
          closeRelay();
        }

        if (streamAbort.signal.aborted) {
          if (res.headersSent && !res.writableEnded) {
            res.end();
          } else if (!res.destroyed && !res.writableEnded) {
            res.destroy();
          }
          return true;
        }
        if (result.sentBytes === 0 && !res.headersSent) {
          const cleanErr = result.stderr
            .replace(/https?:\/\/\S+/g, '[akış]')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(-240);
          res.status(422).json({
            detail: cleanErr
              ? `Akış işleme başarısız: ${cleanErr}`
              : 'Akış sunucuda birleştirilemedi.',
          });
        } else if (!res.writableEnded) {
          res.end();
        }
        return true;
      };

      const effectiveSplitAudioUrl = reqAudioUrl || resolvedPlatform?.audioUrl || '';

      if (forceHls) {
        const baseName =
          resolvedPlatform?.suggestedName ||
          path.basename(initialUrlObj.pathname) ||
          'morph-hls';
        await tryServerHlsMux(initialUrlObj.toString(), baseName, undefined, effectiveSplitAudioUrl || undefined, true);
        return;
      }

      if (effectiveSplitAudioUrl && mode !== 'audio' && mode !== 'thumbnail' && mode !== 'file' && (await hasSystemFfmpeg())) {
        const baseName =
          resolvedPlatform?.suggestedName ||
          path.basename(initialUrlObj.pathname) ||
          'morph-video';
        await tryServerHlsMux(initialUrlObj.toString(), baseName, undefined, effectiveSplitAudioUrl, false);
        return;
      }

      const upstream = await safeFetch(initialUrlObj.toString(), {
        signal: streamAbort.signal,
        headers: mergedUpstreamHeaders,
      });
      if (!upstream.ok) {
        await upstream.body?.cancel().catch(() => {});
        const retryAfter = upstream.headers.get('retry-after');
        if (retryAfter) res.setHeader('Retry-After', retryAfter);
        const passStatus =
          upstream.status === 429 ||
          upstream.status === 401 ||
          upstream.status === 403 ||
          upstream.status === 404
            ? upstream.status
            : isSocial
              ? 422
              : 502;
        res.status(passStatus).json({
          detail:
            upstream.status === 429
              ? `Uzak sunucu hız sınırına takıldı (HTTP 429${retryAfter ? `, Retry-After: ${retryAfter}` : ''}).`
              : isSocial
                ? buildBlockedSocialDetail()
                : `Uzak sunucu yanıt vermedi (HTTP ${upstream.status}).`,
        });
        return;
      }

      const ct = (upstream.headers.get('content-type') || '').toLowerCase();
      if (isHlsTarget(upstream.url || initialUrlObj.toString(), ct)) {
        await upstream.body?.cancel().catch(() => {});
        const baseName = resolvedPlatform?.suggestedName || path.basename(new URL(upstream.url || initialUrlObj.toString()).pathname) || 'morph-hls';
        await tryServerHlsMux(upstream.url || initialUrlObj.toString(), baseName);
        return;
      }

      if (ct.includes('text/plain') && (isSocial || mode !== 'file')) {
        const previewText = await readTextWithLimit(upstream, 65_536);
        if (previewText.trimStart().startsWith('#EXTM3U')) {
          const baseName = resolvedPlatform?.suggestedName || path.basename(new URL(upstream.url || initialUrlObj.toString()).pathname) || 'morph-hls';
          await tryServerHlsMux(upstream.url || initialUrlObj.toString(), baseName);
          return;
        }
        res.status(422).json({
          detail: 'Bağlantı medya yerine metin belgesi döndürdü. Doğrudan medya bağlantısı veya Akış Avcısı kullan.',
        });
        return;
      }

      if (ct.includes('text/html') || ct.includes('application/xhtml')) {
        const html = await readTextWithLimit(upstream);
        const pageUrl = upstream.url || initialUrlObj.toString();
        const nestedResolved = await resolveMediaFromHtmlWithIframes(html, mode, pageUrl, serverHttpFetcher);
        const mediaUrl = nestedResolved?.url || resolveMediaFromHtml(html, mode, pageUrl);

        if (!mediaUrl) {
          res.status(422).json({detail: buildBlockedSocialDetail()});
          return;
        }
        const resolved = new URL(mediaUrl, pageUrl);
        if ((resolved.protocol !== 'http:' && resolved.protocol !== 'https:') || isBlockedHost(resolved.hostname)) {
          res.status(400).json({detail: 'Çözümlenen medya adresi geçersiz.'});
          return;
        }
        if (isHlsTarget(resolved.toString(), '')) {
          await tryServerHlsMux(
            resolved.toString(),
            resolvedPlatform?.suggestedName || 'morph-hls',
            nestedResolved?.referer || pageUrl
          );
          return;
        }
        const mediaRes = await safeFetch(resolved.toString(), {
          signal: streamAbort.signal,
          headers: {
            'User-Agent': mergedUpstreamHeaders['User-Agent'] || BROWSER_USER_AGENT,
            Accept: '*/*',
            Referer: nestedResolved?.referer || mergedUpstreamHeaders.Referer || pageUrl,
            ...(mergedUpstreamHeaders.Cookie ? {Cookie: mergedUpstreamHeaders.Cookie} : {}),
          },
        });
        if (!mediaRes.ok || !mediaRes.body) {
          await mediaRes.body?.cancel().catch(() => {});
          res.status(502).json({detail: 'Medya akışı indirilemedi.'});
          return;
        }
        const mCt = (mediaRes.headers.get('content-type') || 'application/octet-stream').toLowerCase();
        if (isHlsTarget(mediaRes.url || resolved.toString(), mCt)) {
          await mediaRes.body.cancel().catch(() => {});
          await tryServerHlsMux(
            mediaRes.url || resolved.toString(),
            resolvedPlatform?.suggestedName || 'morph-hls',
            nestedResolved?.referer || pageUrl
          );
          return;
        }
        if (isHtmlOrWebCt(mCt) || ((isSocial || mode !== 'file') && isNonMediaCt(mCt))) {
          await mediaRes.body.cancel().catch(() => {});
          res.status(422).json({detail: buildBlockedSocialDetail()});
          return;
        }
        const urlName = resolvedPlatform?.suggestedName || path.basename(resolved.pathname) || 'morph-download';
        if (hasValidServerTrim && mode !== 'thumbnail' && mode !== 'file' && (await hasSystemFfmpeg())) {
          await mediaRes.body?.cancel().catch(() => {});
          await tryServerHlsMux(
            mediaRes.url || resolved.toString(),
            urlName,
            nestedResolved?.referer || pageUrl,
            undefined,
            false,
            mCt.includes('webm') ? 'webm' : 'mp4'
          );
          return;
        }
        const streamed = await streamValidatedMedia(mediaRes, mCt, urlName);
        if (!streamed) {
          res.status(422).json({detail: buildBlockedSocialDetail()});
        }
        return;
      }

      // Reject non-media or empty responses for social URLs or video/audio/thumbnail requests
      if (isSocial && (isNonMediaCt(ct) || (!ct.startsWith('video/') && !ct.startsWith('audio/') && !ct.startsWith('image/') && !resolvedPlatform))) {
        await upstream.body?.cancel().catch(() => {});
        res.status(422).json({detail: buildBlockedSocialDetail()});
        return;
      }
      if (isHtmlOrWebCt(ct) || ((mode === 'video' || mode === 'audio' || mode === 'thumbnail') && isNonMediaCt(ct))) {
        await upstream.body?.cancel().catch(() => {});
        res.status(422).json({
          detail: 'Bağlantı dosya/medya yerine HTML veya metin/JSON belgesi döndürdü. Doğrudan dosya bağlantısı veya yedek indirici (Cobalt / yt-dlp) kullan.',
        });
        return;
      }

      const urlName =
        resolvedPlatform?.suggestedName || path.basename(new URL(upstream.url).pathname) || 'morph-download';
      if (hasValidServerTrim && mode !== 'thumbnail' && mode !== 'file' && (await hasSystemFfmpeg())) {
        await upstream.body?.cancel().catch(() => {});
        await tryServerHlsMux(
          upstream.url || initialUrlObj.toString(),
          urlName,
          undefined,
          undefined,
          false,
          ct.includes('webm') ? 'webm' : 'mp4'
        );
        return;
      }
      const streamed = await streamValidatedMedia(upstream, ct || 'application/octet-stream', urlName, resolvedPlatform?.expectedBytes);
      if (!streamed) {
        res.status(422).json({
          detail: isSocial
            ? buildBlockedSocialDetail()
            : 'Uzak sunucu boş (0 B) dosya döndürdü. Bağlantı geçersiz veya erişime kapalı olabilir.',
        });
      }
    } catch (error) {
      if (streamAbort.signal.aborted) return;
      if (!res.headersSent) {
        const msg = error instanceof Error ? error.message : '';
        const safeDetail =
          msg === 'Blocked URL' || msg === 'Blocked resolved IP'
            ? 'Engellenen veya geçersiz bağlantı adresi.'
            : msg === 'Too many redirects'
              ? 'Çok fazla yönlendirme nedeniyle bağlantı açılamadı.'
              : 'Bağlantı indirilemedi.';
        res.status(502).json({detail: safeDetail});
      }
    }
  });

  // Lightweight YouTube metadata & exact duration probe for Web/PWA clip trimming
  app.post('/api/yt-meta', proxyApiLimiter, express.json({limit: '8kb'}), async (req, res) => {
    const rawId = typeof req.body?.videoId === 'string' ? req.body.videoId.trim() : '';
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const videoId = /^[A-Za-z0-9_-]{6,20}$/.test(rawId)
      ? rawId
      : (() => {
          const id = rawUrl ? extractYouTubeId(rawUrl) : null;
          return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : '';
        })();
    if (!videoId) {
      res.status(400).json({ok: false, detail: 'Invalid YouTube videoId'});
      return;
    }
    const parseColonDuration = (text: string): number => {
      const clean = text.trim();
      if (!/^\d{1,2}(?::\d{1,2}){1,2}$/.test(clean)) return 0;
      const parts = clean.split(':').map((p) => Number(p));
      if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      return 0;
    };
    const findVideoRendererDuration = (node: unknown, targetId: string, depth = 0): {durationSec: number; title?: string; author?: string} | null => {
      if (!node || typeof node !== 'object' || depth > 14) return null;
      if (Array.isArray(node)) {
        for (const item of node) {
          const found = findVideoRendererDuration(item, targetId, depth + 1);
          if (found) return found;
        }
        return null;
      }
      const obj = node as Record<string, unknown>;
      if (obj.videoId === targetId) {
        const lenObj = obj.lengthText as {simpleText?: string} | undefined;
        let sec = lenObj?.simpleText ? parseColonDuration(lenObj.simpleText) : 0;
        if (sec <= 0 && Array.isArray(obj.thumbnailOverlays)) {
          for (const ov of obj.thumbnailOverlays) {
            const tr = (ov as Record<string, unknown>)?.thumbnailOverlayTimeStatusRenderer as
              | {text?: {simpleText?: string}}
              | undefined;
            if (tr?.text?.simpleText) {
              sec = parseColonDuration(tr.text.simpleText);
              if (sec > 0) break;
            }
          }
        }
        if (sec > 0) {
          const titleRuns = (obj.title as {runs?: Array<{text?: string}>; simpleText?: string} | undefined);
          const title = titleRuns?.simpleText || titleRuns?.runs?.map((r) => r.text || '').join('') || undefined;
          const ownerRuns = (obj.ownerText as {runs?: Array<{text?: string}>} | undefined);
          const author = ownerRuns?.runs?.[0]?.text || undefined;
          return {durationSec: sec, title, author};
        }
      }
      for (const val of Object.values(obj)) {
        if (val && typeof val === 'object') {
          const found = findVideoRendererDuration(val, targetId, depth + 1);
          if (found) return found;
        }
      }
      return null;
    };

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    let durationSec = 0;
    let title: string | undefined;
    let author: string | undefined;
    try {
      // 1) Fast InnerTube ANDROID_VR 1.60.19 player probe (~30KB JSON, exact seconds)
      try {
        const vrUa =
          'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';
        const pRes = await safeFetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
          method: 'POST',
          signal: ctrl.signal,
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': vrUa,
            'X-YouTube-Client-Name': '28',
            'X-YouTube-Client-Version': '1.60.19',
          },
          body: JSON.stringify({
            videoId,
            contentCheckOk: true,
            racyCheckOk: true,
            context: {
              client: {
                clientName: 'ANDROID_VR',
                clientVersion: '1.60.19',
                deviceMake: 'Oculus',
                deviceModel: 'Quest 3',
                androidSdkVersion: 32,
                osName: 'Android',
                osVersion: '12L',
                hl: 'en',
                gl: 'US',
              },
            },
          }),
        });
        if (pRes.ok) {
          const pText = await readTextWithLimit(pRes, 450_000);
          const pJson = JSON.parse(pText) as {
            videoDetails?: {lengthSeconds?: string; title?: string; author?: string};
            microformat?: {playerMicroformatRenderer?: {lengthSeconds?: string}};
          };
          const sec =
            Number(pJson?.videoDetails?.lengthSeconds) ||
            Number(pJson?.microformat?.playerMicroformatRenderer?.lengthSeconds) ||
            0;
          if (sec > 0) {
            durationSec = sec;
            title = pJson?.videoDetails?.title || undefined;
            author = pJson?.videoDetails?.author || undefined;
          }
        }
      } catch {
        // Proceed to search fallback
      }

      // 2) InnerTube search by videoId (bypasses playability LOGIN_REQUIRED bot walls on datacenter IPs)
      if (durationSec <= 0) {
        try {
          const sRes = await safeFetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
            method: 'POST',
            signal: ctrl.signal,
            headers: {
              'Content-Type': 'application/json',
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
            body: JSON.stringify({
              query: videoId,
              context: {
                client: {
                  clientName: 'WEB',
                  clientVersion: '2.20250301.00.00',
                  hl: 'en',
                  gl: 'US',
                },
              },
            }),
          });
          if (sRes.ok) {
            const sText = await readTextWithLimit(sRes, 900_000);
            const sJson = JSON.parse(sText);
            const found = findVideoRendererDuration(sJson, videoId);
            if (found && found.durationSec > 0) {
              durationSec = found.durationSec;
              if (!title && found.title) title = found.title;
              if (!author && found.author) author = found.author;
            }
          }
        } catch {
          // Proceed to watch HTML fallback
        }
      }

      // 3) Watch HTML fallback with SOCS consent cookie and full 2.2 MB limit (for unlisted videos)
      if (durationSec <= 0) {
        const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`;
        const ytRes = await safeFetch(watchUrl, {
          signal: ctrl.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
            Accept: 'text/html,application/xhtml+xml',
            Cookie: 'SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg',
          },
        });
        if (ytRes.ok) {
          const html = await readTextWithLimit(ytRes, 2_200_000);
          const lenMatch = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
          if (lenMatch?.[1]) {
            durationSec = Number(lenMatch[1]) || 0;
          }
          if (durationSec <= 0) {
            const approxMatch = html.match(/"approxDurationMs"\s*:\s*"(\d+)"/);
            if (approxMatch?.[1]) {
              durationSec = Math.round(Number(approxMatch[1]) / 1000) || 0;
            }
          }
          if (durationSec <= 0) {
            const isoMatch = html.match(/itemprop=["']duration["'][^>]+content=["'](PT[^"']+)["']/i);
            if (isoMatch?.[1]) {
              const m = isoMatch[1].match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
              if (m) {
                durationSec = (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
              }
            }
          }
          if (!title) {
            const titleMatch = html.match(/"title"\s*:\s*"([^"]{1,200})"/);
            title = titleMatch?.[1]?.replace(/\\u0026/g, '&').replace(/\\"/g, '"') || undefined;
          }
          if (!author) {
            const authorMatch = html.match(/"author"\s*:\s*"([^"]{1,120})"/);
            author = authorMatch?.[1]?.replace(/\\u0026/g, '&').replace(/\\"/g, '"') || undefined;
          }
        }
      }

      res.status(200).json({
        ok: durationSec > 0,
        durationSec: durationSec > 0 ? durationSec : undefined,
        title,
        author,
      });
    } catch {
      res.status(200).json({ok: false});
    } finally {
      clearTimeout(timer);
    }
  });

  // Probe remote file for HTTP Range support, total size, ETag & filename (for parallel chunked accelerator)
  app.post('/api/probe-link', proxyApiLimiter, express.json({limit: '16kb'}), async (req, res) => {
    const rawUrl = String(req.body?.url || '').trim();
    const extraHeaders =
      req.body?.headers && typeof req.body.headers === 'object'
        ? (req.body.headers as Record<string, string>)
        : {};
    if (!rawUrl) {
      res.status(400).json({ok: false, detail: 'Empty URL'});
      return;
    }

    const parsed = parseExternalHttpUrl(rawUrl, true);
    if (!parsed) {
      res.status(400).json({ok: false, detail: 'Invalid or blocked URL'});
      return;
    }

    const cleanHdrVal = (v: unknown, max = 1024) =>
      typeof v === 'string' ? v.replace(/[\r\n\0]+/g, ' ').trim().slice(0, max) : '';
    const safeForwardHeaders: Record<string, string> = {
      'User-Agent': cleanHdrVal(extraHeaders['User-Agent'] || extraHeaders['user-agent'], 512) || BROWSER_USER_AGENT,
      Accept: '*/*',
      'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
    };
    const safeRef = cleanHdrVal(extraHeaders.Referer || extraHeaders.referer, 2048);
    const safeOrig = cleanHdrVal(extraHeaders.Origin || extraHeaders.origin, 512);
    const safeCk = cleanHdrVal(extraHeaders.Cookie || extraHeaders.cookie, 4096);
    if (safeRef && /^https?:\/\//i.test(safeRef)) safeForwardHeaders.Referer = safeRef;
    if (safeOrig && /^https?:\/\//i.test(safeOrig)) safeForwardHeaders.Origin = safeOrig;
    if (safeCk) safeForwardHeaders.Cookie = safeCk;

    const extractDispName = (disp: string | null): string => {
      if (!disp) return '';
      const utf8 = disp.match(/filename\*=UTF-8''([^;\r\n]+)/i);
      if (utf8?.[1]) {
        try {
          return decodeURIComponent(utf8[1].trim().replace(/^"|"$/g, ''));
        } catch {
          return utf8[1].trim().replace(/^"|"$/g, '');
        }
      }
      const basic = disp.match(/filename="?([^";\r\n]+)"?/i);
      return basic?.[1]?.trim() || '';
    };

    try {
      // Use a tiny 1-byte Range GET probe: universally verifies true 206 Partial Content support & total size
      const probeRes = await safeFetch(parsed.toString(), {
        method: 'GET',
        headers: {
          ...safeForwardHeaders,
          Range: 'bytes=0-0',
        },
        signal: AbortSignal.timeout(12_000),
      });
      // Immediately cancel body so we never waste bandwidth
      await probeRes.body?.cancel().catch(() => {});

      const ct = (probeRes.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim().toLowerCase();
      if (!probeRes.ok && probeRes.status !== 206) {
        res.json({ok: false, status: probeRes.status, acceptRanges: false, contentLength: 0, contentType: ct});
        return;
      }

      const isHtml = ct.includes('text/html') || ct.includes('application/xhtml');
      let totalLength = 0;
      let acceptRanges = false;

      const contentRange = probeRes.headers.get('content-range') || '';
      const rangeMatch = contentRange.match(/^bytes\s+\d+-\d+\/(\d+)$/i);
      if (probeRes.status === 206 && rangeMatch?.[1]) {
        totalLength = Number(rangeMatch[1]) || 0;
        acceptRanges = totalLength > 0;
      } else {
        totalLength = Number(probeRes.headers.get('content-length') || 0) || 0;
        acceptRanges = false;
      }

      const finalUrl = probeRes.url || parsed.toString();
      const dispName = extractDispName(probeRes.headers.get('content-disposition'));
      const pathName = (() => {
        try {
          return decodeURIComponent(path.basename(new URL(finalUrl).pathname));
        } catch {
          return '';
        }
      })();
      const filename = dispName || (pathName && pathName.includes('.') ? pathName : '');

      res.json({
        ok: true,
        finalUrl,
        contentLength: totalLength,
        acceptRanges: !isHtml && acceptRanges,
        isHtml,
        contentType: ct,
        filename,
        etag: probeRes.headers.get('etag') || '',
        lastModified: probeRes.headers.get('last-modified') || '',
      });
    } catch (error) {
      res.json({
        ok: false,
        acceptRanges: false,
        contentLength: 0,
        detail: error instanceof Error ? error.message : 'Probe failed',
      });
    }
  });

  // SSRF-safe server-side Page + 2-Level Iframe Media Sniffer for Web/PWA
  app.post('/api/sniff-page', proxyApiLimiter, express.json({limit: '16kb'}), async (req, res) => {
    const rawUrl = String(req.body?.url || '').trim();
    const followIframes = req.body?.followIframes !== false;
    const cleanHdr = (v: unknown, max = 1024) =>
      typeof v === 'string' ? v.replace(/[\r\n\0]+/g, ' ').trim().slice(0, max) : '';
    const parsed = parseExternalHttpUrl(rawUrl, true);
    if (!parsed) {
      res.status(400).json({ok: false, detail: 'Geçersiz veya engellenen URL.'});
      return;
    }

    const ua = cleanHdr(req.body?.userAgent, 512) || BROWSER_USER_AGENT;
    const reqRef = cleanHdr(req.body?.referer, 2048);
    const reqCookie = cleanHdr(req.body?.cookie, 4096);

    const isChallengeBody = (status: number, body: string) =>
      (status === 403 || status === 503) &&
      /cf-browser-verification|challenge-platform|just a moment|__cf_chl_|turnstile/i.test(body);

    const extractIframesFromHtml = (html: string, baseUrl: string, seen: Set<string>, limit: number): string[] => {
      const out: string[] = [];
      const pushUrl = (raw: string) => {
        if (out.length >= limit) return;
        const cleaned = raw
          .replace(/&amp;/gi, '&')
          .replace(/\\u002F/gi, '/')
          .replace(/\\\//g, '/')
          .trim();
        if (!cleaned || cleaned.startsWith('javascript:') || cleaned.startsWith('about:') || cleaned.startsWith('data:')) {
          return;
        }
        try {
          const abs = new URL(cleaned.startsWith('//') ? `https:${cleaned}` : cleaned, baseUrl).toString();
          if (!/^https?:\/\//i.test(abs) || seen.has(abs)) return;
          if (/doubleclick|googlesyndication|google-analytics|googletagmanager|facebook\.com\/plugins|recaptcha|hcaptcha|turnstile|challenges\.cloudflare|cloudflareinsights\.com|beacon\.min\.js|mc\.yandex|clarity\.ms|hotjar|sentry\.io|onesignal|criteo|taboola|outbrain|mgid|disqus\.com|\.(?:js|css|png|jpg|jpeg|webp|gif|svg|woff2?)(?:[?#]|$)/i.test(abs)) {
            return;
          }
          seen.add(abs);
          out.push(abs);
        } catch {
          // ignore bad iframe url
        }
      };

      for (const m of html.matchAll(/<iframe[^>]+(?:src|data-src|data-lazy-src|data-embed)\s*=\s*["']([^"']+)["']/gi)) {
        if (m[1]) pushUrl(m[1]);
      }
      for (const m of html.matchAll(/(?:embedUrl|player_url|iframeSrc|iframe_url|embed_url)\s*[:=]\s*["']((?:https?:)?\\?\/\\?\/[^"']+)["']/gi)) {
        if (m[1]) pushUrl(m[1]);
      }
      for (const m of html.matchAll(/atob\(\s*["']([A-Za-z0-9+/=]{16,420})["']\s*\)/gi)) {
        try {
          const dec = Buffer.from(m[1], 'base64').toString('utf8').trim();
          if (/^https?:\/\//i.test(dec)) pushUrl(dec);
        } catch {
          // ignore invalid base64
        }
      }
      return out;
    };

    const fetchPageHtml = async (
      target: string,
      referer?: string
    ): Promise<{html: string; finalUrl: string; contentType: string; challenge: boolean}> => {
      const targetParsed = parseExternalHttpUrl(target, true);
      if (!targetParsed) return {html: '', finalUrl: target, contentType: '', challenge: false};
      const hdrs: Record<string, string> = {
        'User-Agent': ua,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
        'Upgrade-Insecure-Requests': '1',
      };
      if (referer && /^https?:\/\//i.test(referer)) hdrs.Referer = referer;
      if (reqCookie && targetParsed.origin === parsed.origin) hdrs.Cookie = reqCookie;
      const r = await safeFetch(targetParsed.toString(), {
        headers: hdrs,
        signal: AbortSignal.timeout(12_000),
      });
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (!r.ok) {
        const errBody = ct.includes('html') || ct.includes('text') ? await readTextWithLimit(r, 64_000).catch(() => '') : '';
        if (!errBody) await r.body?.cancel().catch(() => {});
        return {
          html: '',
          finalUrl: r.url || targetParsed.toString(),
          contentType: ct,
          challenge: isChallengeBody(r.status, errBody),
        };
      }
      if (!ct.includes('html') && !ct.includes('xml') && !ct.includes('text') && !ct.includes('json') && !ct.includes('mpegurl')) {
        await r.body?.cancel().catch(() => {});
        return {html: '', finalUrl: r.url || targetParsed.toString(), contentType: ct, challenge: false};
      }
      const html = await readTextWithLimit(r, 1_500_000);
      return {
        html,
        finalUrl: r.url || targetParsed.toString(),
        contentType: ct,
        challenge: isChallengeBody(r.status, html),
      };
    };

    try {
      const main = await fetchPageHtml(parsed.toString(), reqRef || undefined);
      const frames: Array<{url: string; referer: string; html: string; label: string}> = [];
      let blockedByChallenge = main.challenge;
      if (main.html) {
        frames.push({
          url: main.finalUrl,
          referer: reqRef || main.finalUrl,
          html: main.html,
          label: 'Ana Sayfa',
        });
      }

      if (followIframes && main.html) {
        const seenFrames = new Set<string>([main.finalUrl]);
        const level1Urls = extractIframesFromHtml(main.html, main.finalUrl, seenFrames, 5);
        const level1Pages = await Promise.all(
          level1Urls.map((iframeUrl) =>
            fetchPageHtml(iframeUrl, main.finalUrl)
              .then((resSub) => ({iframeUrl, ...resSub}))
              .catch(() => ({iframeUrl, html: '', finalUrl: iframeUrl, contentType: '', challenge: false}))
          )
        );
        const level2Tasks: Array<{url: string; referer: string}> = [];
        for (const sub of level1Pages) {
          if (sub.challenge) blockedByChallenge = true;
          if (sub.html) {
            let subHost = 'iframe';
            try {
              subHost = new URL(sub.finalUrl).hostname;
            } catch {
              // ignore
            }
            frames.push({
              url: sub.finalUrl,
              referer: main.finalUrl,
              html: sub.html,
              label: `iframe (${subHost})`,
            });
            const nested = extractIframesFromHtml(sub.html, sub.finalUrl, seenFrames, 2);
            for (const nUrl of nested) {
              if (level2Tasks.length < 4) {
                level2Tasks.push({url: nUrl, referer: sub.finalUrl});
              }
            }
          }
        }
        if (level2Tasks.length > 0) {
          const level2Pages = await Promise.all(
            level2Tasks.map((t) =>
              fetchPageHtml(t.url, t.referer)
                .then((resSub) => ({...t, ...resSub}))
                .catch(() => ({...t, html: '', finalUrl: t.url, contentType: '', challenge: false}))
            )
          );
          for (const sub2 of level2Pages) {
            if (sub2.challenge) blockedByChallenge = true;
            if (sub2.html) {
              let subHost = 'embed';
              try {
                subHost = new URL(sub2.finalUrl).hostname;
              } catch {
                // ignore
              }
              frames.push({
                url: sub2.finalUrl,
                referer: sub2.referer,
                html: sub2.html,
                label: `embed (${subHost})`,
              });
            }
          }
        }
      }

      const titleMatch = main.html.match(/<title[^>]*>([^<]{1,180})<\/title>/i);
      const pageTitle = titleMatch?.[1]?.replace(/\s+/g, ' ').trim() || '';

      res.json({
        ok: true,
        finalUrl: main.finalUrl,
        contentType: main.contentType,
        title: pageTitle,
        blockedByChallenge,
        frames: frames.map((f) => ({
          url: f.url,
          referer: f.referer,
          label: f.label,
          html: f.html.slice(0, 650_000),
        })),
      });
    } catch (error) {
      res.status(502).json({
        ok: false,
        detail: error instanceof Error ? error.message : 'Sayfa taranamadı.',
      });
    }
  });

  // SSRF-safe Live IDM Browser Proxy for Web/Desktop (strips X-Frame-Options/CSP & injects read-only IDM Spy)
  app.get('/api/idm-proxy', proxyApiLimiter, async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    const rawRef = String(req.query.ref || '').trim();
    const mode = String(req.query.mode || 'desktop').toLowerCase() === 'mobile' ? 'mobile' : 'desktop';
    const parsed = parseExternalHttpUrl(rawUrl, true);
    if (!parsed) {
      res.status(400).type('text/plain').send('Geçersiz veya engellenen adres.');
      return;
    }

    const desktopUa =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const mobileUa =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
    const effUa = mode === 'mobile' ? mobileUa : desktopUa;
    const hdrs: Record<string, string> = {
      'User-Agent': effUa,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
      'Upgrade-Insecure-Requests': '1',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'none',
      'Sec-Fetch-User': '?1',
    };
    const cleanRef = rawRef.replace(/[\r\n\0]+/g, '').trim().slice(0, 2048);
    if (cleanRef && /^https?:\/\//i.test(cleanRef)) {
      hdrs.Referer = cleanRef;
      hdrs['Sec-Fetch-Site'] = 'cross-site';
    }

    try {
      const upstream = await safeFetch(parsed.toString(), {
        headers: hdrs,
        signal: AbortSignal.timeout(15_000),
      });
      const finalUrl = upstream.url || parsed.toString();
      const finalObj = new URL(finalUrl);
      const ct = (upstream.headers.get('content-type') || '').toLowerCase();

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader(
        'Content-Security-Policy',
        'sandbox allow-scripts allow-forms allow-popups allow-presentation'
      );

      // Direct media link opened in Capture Browser: report directly to parent modal
      if (
        ct.startsWith('video/') ||
        ct.startsWith('audio/') ||
        ct.includes('mpegurl') ||
        ct.includes('dash+xml') ||
        /\.m3u8(?:[?#]|$)|\.mp4(?:[?#]|$)|\.webm(?:[?#]|$)/i.test(finalUrl)
      ) {
        await upstream.body?.cancel().catch(() => {});
        const isHls = ct.includes('mpegurl') || /\.m3u8(?:[?#]|$)/i.test(finalUrl);
        const payloadJson = JSON.stringify({
          __morphIdm: 1,
          type: 'stream',
          url: finalUrl,
          kind: isHls ? 'stream' : ct.startsWith('audio/') ? 'audio' : 'video',
          ext: isHls ? 'M3U8' : ct.startsWith('audio/') ? 'MP3' : 'MP4',
          referer: cleanRef || finalUrl,
          origin: finalObj.origin,
          userAgent: effUa,
          sourceFrame: 'Doğrudan',
        }).replace(/</g, '\\u003c');
        res.status(200).type('text/html; charset=utf-8').send(
          `<!doctype html><html><body style="margin:0;background:#0b0b14;color:#e5e7eb;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center">` +
            `<div><p style="font-weight:700;font-size:15px;color:#34d399">Medya Akışı Yakalandı!</p><p style="font-size:12px;opacity:.75">Sağ alttaki indir düğmesinden hemen indirebilirsiniz.</p></div>` +
            `<script>try{window.top.postMessage(${payloadJson},'*');}catch(e){}</script></body></html>`
        );
        return;
      }

      if (!ct.includes('html') && !ct.includes('xhtml') && !ct.includes('xml')) {
        await upstream.body?.cancel().catch(() => {});
        res.status(upstream.status || 502).type('text/html; charset=utf-8').send(
          `<!doctype html><html><body style="margin:0;background:#0b0b14;color:#cbd5e1;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center">` +
            `<div><p style="font-weight:700">Bu adres HTML sayfası değil (HTTP ${upstream.status}).</p></div></body></html>`
        );
        return;
      }

      let html = await readTextWithLimit(upstream, 2_000_000);

      // Handle Google /sorry/ or reCAPTCHA anti-bot pages gracefully (Google blocks server-proxy IPs)
      const isGoogleBlocked =
        /(?:^|\.)google\.[a-z.]+$/i.test(finalObj.hostname) &&
        (finalObj.pathname.startsWith('/sorry') ||
          /g-recaptcha|unusual traffic|sıra dışı bir trafik|Site anahtarı için geçersiz alan/i.test(html));
      if (isGoogleBlocked) {
        const origQ =
          parsed.searchParams.get('q') ||
          finalObj.searchParams.get('q') ||
          (() => {
            try {
              const cont = finalObj.searchParams.get('continue');
              return cont ? new URL(cont).searchParams.get('q') || '' : '';
            } catch {
              return '';
            }
          })();
        const ddgUrl = origQ
          ? `https://html.duckduckgo.com/html/?q=${encodeURIComponent(origQ)}`
          : 'https://html.duckduckgo.com/html/';
        const ddgJson = JSON.stringify({__morphIdm: 1, type: 'navigate', url: ddgUrl}).replace(/</g, '\\u003c');
        res.status(200).type('text/html; charset=utf-8').send(
          `<!doctype html><html><body style="margin:0;background:#0b0b14;color:#e5e7eb;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center">` +
            `<div style="max-width:360px;background:#131320;border:1px solid #26263a;border-radius:18px;padding:20px">` +
            `<p style="margin:0 0 8px;font-weight:700;font-size:15px;color:#f8fafc">Google Vekil Aramayı Engelledi</p>` +
            `<p style="margin:0 0 16px;font-size:12px;line-height:1.5;color:#94a3b8">Google, sunucu bağlantılarından gelen aramalara reCAPTCHA doğrulaması zorunlu tutar. Aramaya DuckDuckGo ile kesintisiz devam edebilirsin.</p>` +
            `<button id="ddgBtn" style="min-height:42px;padding:0 16px;border-radius:12px;border:1px solid rgba(168,85,247,.5);background:linear-gradient(90deg,#ec4899,#8b5cf6);color:#fff;font-weight:700;font-size:12px;cursor:pointer">DuckDuckGo ile Ara</button>` +
            `</div><script>document.getElementById('ddgBtn').onclick=function(){try{window.top.postMessage(${ddgJson},'*');}catch(e){}};try{window.top.postMessage({__morphIdm:1,type:'nav',url:${JSON.stringify(finalUrl).replace(/</g, '\\u003c')},challenge:false},'*');}catch(e){}</script></body></html>`
        );
        return;
      }

      const isCompactChallengeHtml = html.length < 60_000;
      const hasChallengeTitle =
        /<title[^>]*>[^<]*(?:just a moment|attention required|checking your browser|verify you are human|human verification|security check|doğrulama|erişim doğrul|bir dakika|ddos-guard)[^<]*<\/title>/i.test(
          html
        );
      const hasChallengeBody =
        /cf-browser-verification|challenge-platform|__cf_chl_|challenges\.cloudflare\.com\/turnstile|ddos-guard|erişim doğrulanıyor|insan olduğunuzu doğruluyoruz|verifying you are human|checking if the site connection is secure/i.test(
          html
        );
      const isCfBlocked =
        ((upstream.status === 403 || upstream.status === 503) && hasChallengeBody) ||
        (isCompactChallengeHtml && (hasChallengeTitle || hasChallengeBody));

      // Compute safe absolute proxy origin so nested iframe URLs NEVER break under <base href="...">
      const rawFwdProto = (
        trustProxyHops > 0
          ? String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
          : String(req.protocol || 'http')
      )
        .split(',')[0]
        .trim()
        .toLowerCase();
      const safeProxyProto = rawFwdProto === 'https' ? 'https' : 'http';
      const rawFwdHost = (
        trustProxyHops > 0
          ? String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000')
          : String(req.get('host') || 'localhost:3000')
      )
        .split(',')[0]
        .trim();
      const safeProxyHost = /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawFwdHost) ? rawFwdHost : 'localhost:3000';
      const proxyBaseUrl = `${safeProxyProto}://${safeProxyHost}/api/idm-proxy`;

      // Strip meta CSP / X-Frame-Options tags so player can render inside our isolated sandbox
      html = html.replace(/<meta[^>]+http-equiv\s*=\s*["']?(?:content-security-policy|x-frame-options)[^"']*["']?[^>]*>/gi, '');

      // Rewrite static nested player iframes through absolute proxyBaseUrl so <base href> never 404s them
      html = html.replace(
        /(<iframe\b[^>]*?\b(?:src|data-src)\s*=\s*)(["'])([^"']+)\2/gi,
        (full, prefix, quote, rawSrc) => {
          const decoded = String(rawSrc || '').replace(/&amp;/gi, '&').trim();
          if (
            !decoded ||
            decoded.startsWith('about:') ||
            decoded.startsWith('javascript:') ||
            decoded.startsWith('data:') ||
            decoded.includes('/api/idm-proxy')
          ) {
            return full;
          }
          if (/doubleclick|googlesyndication|recaptcha|hcaptcha|turnstile|challenges\.cloudflare|facebook\.com\/plugins/i.test(decoded)) {
            return full;
          }
          try {
            const abs = new URL(decoded.startsWith('//') ? `https:${decoded}` : decoded, finalUrl).toString();
            if (!/^https?:\/\//i.test(abs)) return full;
            const proxied = `${proxyBaseUrl}?url=${encodeURIComponent(abs)}&ref=${encodeURIComponent(finalUrl)}&mode=${mode}`;
            return `${prefix}${quote}${proxied}${quote}`;
          } catch {
            return full;
          }
        }
      );

      const safePageUrlJson = JSON.stringify(finalUrl).replace(/</g, '\\u003c');
      const safeOriginJson = JSON.stringify(finalObj.origin).replace(/</g, '\\u003c');
      const safeUaJson = JSON.stringify(effUa).replace(/</g, '\\u003c');
      const safeHostJson = JSON.stringify(finalObj.hostname).replace(/</g, '\\u003c');
      const safeModeJson = JSON.stringify(mode);
      const safeProxyBaseJson = JSON.stringify(proxyBaseUrl).replace(/</g, '\\u003c');
      const safeBaseHref = finalUrl.replace(/["<>]/g, '');

      const spyBootstrap = `<base href="${safeBaseHref}">
<script>(function(){
  var PAGE_URL=${safePageUrlJson};
  var PAGE_ORIGIN=${safeOriginJson};
  var PAGE_UA=${safeUaJson};
  var PAGE_HOST=${safeHostJson};
  var PAGE_MODE=${safeModeJson};
  var PROXY_BASE=${safeProxyBaseJson};
  try{
    var _ls=window.localStorage;
    void _ls.length;
  }catch(_e){
    try{
      var _m={};
      var _s={getItem:function(k){return Object.prototype.hasOwnProperty.call(_m,k)?_m[k]:null;},setItem:function(k,v){_m[k]=String(v);},removeItem:function(k){delete _m[k];},clear:function(){_m={};},key:function(i){return Object.keys(_m)[i]||null;},get length(){return Object.keys(_m).length;}};
      Object.defineProperty(window,'localStorage',{value:_s,configurable:true});
      Object.defineProperty(window,'sessionStorage',{value:_s,configurable:true});
    }catch(_e2){}
  }
  var sent={};
  var post=function(msg){try{window.top.postMessage(msg,'*');}catch(e){}};
  var readPageTitle=function(){
    try{
      var og=document.querySelector('meta[property="og:title"],meta[name="twitter:title"]');
      var h1=document.querySelector('h1');
      return ((og&&og.getAttribute('content'))||(h1&&h1.textContent)||document.title||'').trim();
    }catch(e){return '';}
  };
  post({__morphIdm:1,type:'nav',url:PAGE_URL,title:readPageTitle(),challenge:${isCfBlocked ? 'true' : 'false'}});
  var resolveAbs=function(u){
    try{
      if(!u||typeof u!=='string')return '';
      u=u.trim().replace(/&amp;/g,'&');
      if(u.indexOf('blob:')===0||u.indexOf('data:')===0||u.indexOf('javascript:')===0||u.indexOf('mailto:')===0||u.indexOf('tel:')===0)return '';
      if(u.indexOf('//')===0)u='https:'+u;
      return new URL(u,PAGE_URL).href;
    }catch(e){return '';}
  };
  var unwrapSearchRedirect=function(abs){
    try{
      var u=new URL(abs);
      if(/(?:^|\\.)duckduckgo\\.com$/i.test(u.hostname)&&u.pathname.indexOf('/l/')===0){
        var uddg=u.searchParams.get('uddg');
        if(uddg&&/^https?:\\/\\//i.test(uddg))return uddg;
      }
      if(/(?:^|\\.)google\\.[a-z.]+$/i.test(u.hostname)&&u.pathname==='/url'){
        var gq=u.searchParams.get('q')||u.searchParams.get('url');
        if(gq&&/^https?:\\/\\//i.test(gq))return gq;
      }
    }catch(e){}
    return abs;
  };
  var isTopProxied=(function(){try{return window.parent===window.top;}catch(e){return true;}})();
  if(isTopProxied){
    try{
      var _origOpen=window.open;
      window.open=function(u){
        var abs=resolveAbs(typeof u==='string'?u:'');
        if(abs&&abs.indexOf('http')===0){
          post({__morphIdm:1,type:'navigate',url:unwrapSearchRedirect(abs)});
          return null;
        }
        return _origOpen?_origOpen.apply(this,arguments):null;
      };
    }catch(_oe){}
    document.addEventListener('click',function(ev){
      try{
        if(ev.defaultPrevented)return;
        var el=ev.target;
        while(el&&el.tagName!=='A'){el=el.parentElement;}
        if(!el)return;
        var rawHref=el.getAttribute('href');
        if(!rawHref||rawHref.charAt(0)==='#'||/^javascript:/i.test(rawHref)||/^mailto:/i.test(rawHref)||/^tel:/i.test(rawHref))return;
        var abs=resolveAbs(rawHref);
        if(!abs||abs.indexOf('http')!==0)return;
        var target=unwrapSearchRedirect(abs);
        if(target&&target.indexOf('http')===0){
          ev.preventDefault();
          ev.stopPropagation();
          post({__morphIdm:1,type:'navigate',url:target});
        }
      }catch(x){}
    },true);
    document.addEventListener('submit',function(ev){
      try{
        var form=ev.target;
        if(!form||form.tagName!=='FORM')return;
        var method=(form.getAttribute('method')||'get').toLowerCase();
        var action=resolveAbs(form.getAttribute('action')||PAGE_URL)||PAGE_URL;
        var isDdgForm=/duckduckgo\\.com\\/html/i.test(action)||/duckduckgo\\.com$/i.test(PAGE_HOST);
        if(method==='get'||isDdgForm){
          var fd=new FormData(form);
          var dest=new URL(isDdgForm?'https://html.duckduckgo.com/html/':action);
          dest.search='';
          fd.forEach(function(val,key){
            if(typeof val==='string')dest.searchParams.append(key,val);
          });
          ev.preventDefault();
          ev.stopPropagation();
          post({__morphIdm:1,type:'navigate',url:dest.toString()});
        }
      }catch(x){}
    },true);
  }
  var report=function(rawUrl,kind,ext,srcTag){
    var abs=resolveAbs(rawUrl);
    if(!abs||abs.indexOf('http')!==0||abs.indexOf('/api/idm-proxy')!==-1)return;
    var low=abs.split('?')[0].toLowerCase();
    if(/\\.(ts|m4s|key|js|css|woff2?|ttf|svg|ico|vtt|srt|png|jpe?g|gif|webp)$/.test(low))return;
    if(sent[abs])return;
    sent[abs]=1;
    var isHls=(ext==='M3U8')||/\\.m3u8([?#&]|$)|\\/hls2?\\/|master\\.txt|chunklist/i.test(abs);
    post({
      __morphIdm:1,
      type:'stream',
      url:abs,
      kind:isHls?'stream':(kind||'video'),
      ext:isHls?'M3U8':(ext||'MP4'),
      isHls:isHls,
      referer:PAGE_URL,
      origin:PAGE_ORIGIN,
      userAgent:PAGE_UA,
      sourceFrame:(srcTag||'Canlı')+' ('+PAGE_HOST+')'
    });
  };
  var inspectUrl=function(u,ct,tag){
    var abs=resolveAbs(u);
    if(!abs)return;
    var low=abs.toLowerCase();
    var c=(ct||'').toLowerCase();
    if(c.indexOf('mpegurl')!==-1||/\\.m3u8([?#&]|$)|\\/hls2?\\/|playlist\\.m3u|master\\.txt|chunklist/i.test(low)){
      report(abs,'stream','M3U8',tag);
    }else if(c.indexOf('dash+xml')!==-1||/\\.mpd([?#&]|$)/i.test(low)){
      report(abs,'stream','MPD',tag);
    }else if(c.indexOf('video/')===0||/\\.(mp4|webm|mov|mkv)([?#]|$)|videoplayback|mime=video/i.test(low)){
      report(abs,'video','MP4',tag);
    }else if(c.indexOf('audio/')===0||/\\.(mp3|m4a|ogg|aac|flac)([?#]|$)|mime=audio/i.test(low)){
      report(abs,'audio','MP3',tag);
    }
  };
  var origFetch=window.fetch;
  if(origFetch){
    window.fetch=function(){
      var arg=arguments[0];
      var reqU=(typeof arg==='string')?arg:(arg&&arg.url?arg.url:'');
      inspectUrl(reqU,'','Canlı-Fetch');
      return origFetch.apply(this,arguments).then(function(r){
        try{
          var ct=(r.headers&&r.headers.get('content-type'))||'';
          var ru=r.url||reqU||'';
          inspectUrl(ru,ct,'Canlı-Fetch');
          if(ru&&!/\\.(ts|m4s|js|css)([?#]|$)/i.test(ru)&&(ct.indexOf('text')!==-1||ct.indexOf('octet-stream')!==-1||ru.indexOf('master')!==-1||ru.indexOf('playlist')!==-1)){
            r.clone().text().then(function(t){if(t&&t.trim().indexOf('#EXTM3U')===0)report(ru,'stream','M3U8','Canlı-Fetch');}).catch(function(){});
          }
        }catch(x){}
        return r;
      });
    };
  }
  var origOpen=XMLHttpRequest.prototype.open;
  var origSend=XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open=function(m,u){this.__mU=u;inspectUrl(u,'','Canlı-XHR');return origOpen.apply(this,arguments);};
  XMLHttpRequest.prototype.send=function(){
    this.addEventListener('load',function(){
      try{
        var ru=this.responseURL||this.__mU||'';
        var ct=(this.getResponseHeader&&this.getResponseHeader('content-type'))||'';
        inspectUrl(ru,ct,'Canlı-XHR');
        if(typeof this.responseText==='string'&&this.responseText.trim().indexOf('#EXTM3U')===0){
          report(ru,'stream','M3U8','Canlı-XHR');
        }
      }catch(x){}
    });
    return origSend.apply(this,arguments);
  };
  var captureMediaEl=function(el,tag){
    try{
      if(!el)return;
      var s=el.currentSrc||el.src||(el.getAttribute&&(el.getAttribute('src')||el.getAttribute('data-src')));
      if(s)inspectUrl(s,el.tagName==='AUDIO'?'audio/mpeg':'video/mp4',tag||'Canlı-DOM');
    }catch(x){}
  };
  ['play','loadedmetadata','loadeddata'].forEach(function(evName){
    document.addEventListener(evName,function(ev){captureMediaEl(ev.target,'Canlı-Oynat');},true);
  });
  var perfCursor=0;
  var scanPerf=function(){
    try{
      if(!window.performance||!performance.getEntriesByType)return;
      var entries=performance.getEntriesByType('resource');
      for(var i=perfCursor;i<entries.length;i++){
        var name=entries[i]&&entries[i].name;
        if(name)inspectUrl(name,'','Canlı-Ağ');
      }
      perfCursor=entries.length;
    }catch(x){}
  };
  var scannedScripts=false;
  var scanInlineScripts=function(){
    if(scannedScripts)return;
    scannedScripts=true;
    try{
      var re=/https?:\\/\\/[^"'\\s<>\\\\]+?\\.(?:m3u8|mpd|mp4|webm|mp3|m4a)(?:\\?[^"'\\s<>\\\\]*)?/gi;
      document.querySelectorAll('script:not([src])').forEach(function(sc){
        var txt=sc.textContent||'';
        if(!txt||txt.indexOf('__morphIdm')!==-1||txt.length>400000)return;
        var norm=txt.replace(/\\\\\\//g,'/').replace(/\\\\u002F/gi,'/');
        var ms=norm.match(re);
        if(ms){for(var k=0;k<ms.length&&k<12;k++)inspectUrl(ms[k],'','Canlı-JS');}
      });
    }catch(x){}
  };
  var scanDom=function(){
    try{
      document.querySelectorAll('video,audio,source').forEach(function(el){
        captureMediaEl(el,'Canlı-DOM');
      });
      document.querySelectorAll('iframe').forEach(function(fr){
        if(fr.dataset&&fr.dataset.morphProxied)return;
        var s=fr.getAttribute('src')||fr.getAttribute('data-src');
        if(!s||s.indexOf('/api/idm-proxy')!==-1||s.indexOf('about:')===0||s.indexOf('javascript:')===0)return;
        if(/doubleclick|googlesyndication|recaptcha|hcaptcha|turnstile|cloudflare/i.test(s))return;
        var abs=resolveAbs(s);
        if(abs&&abs.indexOf('http')===0){
          fr.dataset.morphProxied='1';
          fr.src=PROXY_BASE+'?url='+encodeURIComponent(abs)+'&ref='+encodeURIComponent(PAGE_URL)+'&mode='+PAGE_MODE;
        }
      });
      scanPerf();
    }catch(x){}
  };
  var emitTitleIfTop=function(){
    if(!isTopProxied)return;
    var pt=readPageTitle();
    if(pt)post({__morphIdm:1,type:'nav',url:PAGE_URL,title:pt,challenge:${isCfBlocked ? 'true' : 'false'}});
  };
  if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',function(){emitTitleIfTop();scanDom();scanInlineScripts();});}else{emitTitleIfTop();scanDom();scanInlineScripts();}
  setInterval(scanDom,900);
})();</script>`;

      if (/<head[^>]*>/i.test(html)) {
        html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${spyBootstrap}`);
      } else {
        html = `${spyBootstrap}\n${html}`;
      }

      res.status(200).type('text/html; charset=utf-8').send(html);
    } catch (error) {
      res.status(502).type('text/html; charset=utf-8').send(
        `<!doctype html><html><body style="margin:0;background:#0b0b14;color:#fca5a5;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center">` +
          `<div><p style="font-weight:700;font-size:15px">Sayfa vekil tarayıcıda açılamadı</p><p style="font-size:12px;color:#94a3b8">${
            (error instanceof Error ? error.message : 'Bağlantı hatası').replace(/[<>&"]/g, '')
          }</p></div></body></html>`
      );
    }
  });

  // SSRF-safe IDM Media & HLS Variant Prober (returns real size, MIME, Range support & HLS quality list)
  app.post(
    '/api/probe-media',
    proxyApiLimiter,
    express.json({limit: '16kb'}),
    createProbeMediaHandler({
      parseExternalHttpUrl,
      safeFetch,
      readTextWithLimit,
      browserUserAgent: BROWSER_USER_AGENT,
    })
  );

  // SSRF-safe single HTTP Range chunk proxy (max 16 MB per chunk) for parallel chunked accelerator
  app.post('/api/download-range', rangeApiLimiter, express.json({limit: '16kb'}), async (req, res) => {
    const rawUrl = String(req.body?.url || '').trim();
    const start = Number(req.body?.start);
    const end = Number(req.body?.end);
    const extraHeaders =
      req.body?.headers && typeof req.body.headers === 'object'
        ? (req.body.headers as Record<string, string>)
        : {};

    if (
      !rawUrl ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end < start ||
      end - start > 16 * 1024 * 1024
    ) {
      res.status(400).json({detail: 'Invalid range parameters'});
      return;
    }

    const parsed = parseExternalHttpUrl(rawUrl, true);
    if (!parsed) {
      res.status(400).json({detail: 'Invalid or blocked URL'});
      return;
    }

    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) abort.abort();
    });

    const FORBIDDEN_RANGE_HEADERS = new Set([
      'host',
      'cookie',
      'authorization',
      'proxy-authorization',
      'x-forwarded-for',
      'x-real-ip',
      'connection',
      'transfer-encoding',
      'te',
    ]);
    for (const rawKey of Object.keys(extraHeaders)) {
      if (FORBIDDEN_RANGE_HEADERS.has(rawKey.trim().toLowerCase())) {
        res.status(400).json({detail: `Forbidden header: ${rawKey}`});
        return;
      }
    }

    const cleanHdrVal = (v: unknown, max = 1024) =>
      typeof v === 'string' ? v.replace(/[\r\n\0]+/g, ' ').trim().slice(0, max) : '';
    const safeForwardHeaders: Record<string, string> = {
      'User-Agent': cleanHdrVal(extraHeaders['User-Agent'] || extraHeaders['user-agent'], 512) || BROWSER_USER_AGENT,
      Accept: '*/*',
      Range: `bytes=${start}-${end}`,
    };
    const safeRef = cleanHdrVal(extraHeaders.Referer || extraHeaders.referer, 2048);
    const safeOrig = cleanHdrVal(extraHeaders.Origin || extraHeaders.origin, 512);
    const safeLang = cleanHdrVal(extraHeaders['Accept-Language'] || extraHeaders['accept-language'], 128);
    if (safeRef && /^https?:\/\//i.test(safeRef)) safeForwardHeaders.Referer = safeRef;
    if (safeOrig && /^https?:\/\//i.test(safeOrig)) safeForwardHeaders.Origin = safeOrig;
    if (safeLang) safeForwardHeaders['Accept-Language'] = safeLang;

    try {
      const upstream = await safeFetch(parsed.toString(), {
        method: 'GET',
        headers: safeForwardHeaders,
        signal: abort.signal,
      });

      if (upstream.status !== 206 && upstream.status !== 200) {
        const retryAfter = upstream.headers.get('retry-after');
        await upstream.body?.cancel().catch(() => {});
        if (retryAfter) res.setHeader('Retry-After', retryAfter);
        const passStatus =
          upstream.status === 429 ||
          upstream.status === 401 ||
          upstream.status === 403 ||
          upstream.status === 404 ||
          upstream.status === 410
            ? upstream.status
            : 502;
        res.status(passStatus).json({detail: `Upstream HTTP ${upstream.status}`});
        return;
      }

      res.status(upstream.status);
      const ct = upstream.headers.get('content-type');
      const cl = upstream.headers.get('content-length');
      const cr = upstream.headers.get('content-range');
      if (ct) res.setHeader('Content-Type', ct);
      if (cl) res.setHeader('Content-Length', cl);
      if (cr) res.setHeader('Content-Range', cr);

      if (!upstream.body) {
        res.end();
        return;
      }
      pipeWebStreamToResponse(upstream.body, res);
    } catch (error) {
      if (abort.signal.aborted) return;
      if (!res.headersSent) {
        res.status(502).json({detail: error instanceof Error ? error.message : 'Range fetch failed'});
      }
    }
  });

  // SSRF-safe streaming binary proxy (used by in-app APK updater & direct downloads for live progress)
  app.get('/api/download-stream', proxyApiLimiter, async (req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const rawUrl = String(req.query.url || '').trim();
    const parsed = parseExternalHttpUrl(rawUrl, true);
    if (!parsed) {
      res.status(400).json({detail: 'Invalid or blocked URL'});
      return;
    }

    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) abort.abort();
    });

    try {
      const upstream = await safeFetch(
        parsed.toString(),
        {
          method: 'GET',
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            Accept: '*/*',
          },
          signal: abort.signal,
        },
        4
      );
      if (!upstream.ok) {
        await upstream.body?.cancel().catch(() => {});
        res.status(upstream.status === 404 ? 404 : 502).json({
          detail: `Upstream HTTP ${upstream.status}`,
        });
        return;
      }

      const ct = upstream.headers.get('content-type') || 'application/octet-stream';
      const cl = upstream.headers.get('content-length');
      const disp = upstream.headers.get('content-disposition');
      if (ct.toLowerCase().includes('text/html')) {
        await upstream.body?.cancel().catch(() => {});
        res.status(422).json({detail: 'Unexpected HTML payload instead of binary stream.'});
        return;
      }

      res.status(200);
      res.setHeader('Content-Type', ct);
      if (cl) {
        res.setHeader('Content-Length', cl);
        res.setHeader('X-Morph-Expected-Bytes', cl);
      }
      if (disp) res.setHeader('Content-Disposition', disp);
      pipeWebStreamToResponse(upstream.body, res);
    } catch (error) {
      if (abort.signal.aborted) return;
      if (!res.headersSent) {
        res.status(502).json({detail: error instanceof Error ? error.message : 'Stream fetch failed'});
      }
    }
  });

  // Safe proxy for user-configured Cobalt API instances (v10 POST / and v7 POST /api/json)
  app.post('/api/cobalt-proxy', proxyApiLimiter, express.json({limit: '32kb'}), async (req, res) => {
    const rawCobalt = String(req.body?.cobaltUrl || '').trim();
    const apiKey = String(req.body?.apiKey || '').trim();
    const v10Payload = req.body?.v10Payload;
    const v7Payload = req.body?.v7Payload;
    if (!rawCobalt || !v10Payload) {
      res.status(400).json({detail: 'Eksik Cobalt yapılandırması.'});
      return;
    }

    const cobaltBase = parseExternalHttpUrl(rawCobalt, false);
    if (!cobaltBase) {
      res.status(400).json({detail: 'Geçersiz veya engellenen Cobalt sunucu adresi.'});
      return;
    }

    const reqHeaders: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': BROWSER_USER_AGENT,
    };
    if (apiKey) {
      reqHeaders.Authorization = apiKey.startsWith('Api-Key ') ? apiKey : `Api-Key ${apiKey}`;
    }

    try {
      const v10Url = new URL('/', cobaltBase.origin).toString();
      const r10 = await safeFetch(v10Url, {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify(v10Payload),
        signal: AbortSignal.timeout(20_000),
      });
      const t10 = await readTextWithLimit(r10, 2 * 1024 * 1024);
      if (r10.ok && t10.trim().startsWith('{')) {
        res.setHeader('Content-Type', 'application/json');
        res.status(200).send(t10);
        return;
      }

      if (v7Payload) {
        const v7Url = new URL('/api/json', cobaltBase.origin).toString();
        const r7 = await safeFetch(v7Url, {
          method: 'POST',
          headers: reqHeaders,
          body: JSON.stringify(v7Payload),
          signal: AbortSignal.timeout(20_000),
        });
        const t7 = await readTextWithLimit(r7, 2 * 1024 * 1024);
        if (r7.ok && t7.trim().startsWith('{')) {
          res.setHeader('Content-Type', 'application/json');
          res.status(200).send(t7);
          return;
        }
        res.status(502).json({
          detail: `Cobalt sunucusu yanıt vermedi (HTTP ${r10.status} / ${r7.status}).`,
        });
        return;
      }

      res.status(502).json({detail: `Cobalt sunucusu hata döndürdü (HTTP ${r10.status}).`});
    } catch (err) {
      res.status(502).json({
        detail: err instanceof Error ? `Cobalt bağlantı hatası: ${err.message}` : 'Cobalt sunucusuna ulaşılamadı.',
      });
    }
  });

  // Safe proxy for user's optional external Morph Python server (avoids browser CORS / Mixed Content)
  const maxProxyBodyBytes = Math.max(
    1024 * 1024,
    Number.parseInt(process.env.MORPH_PROXY_MAX_BYTES || '', 10) || 100 * 1024 * 1024
  );
  const proxyTimeoutMs = Math.max(
    5_000,
    Number.parseInt(process.env.MORPH_PROXY_TIMEOUT_MS || '', 10) || 120_000
  );

  app.all('/api/morph-proxy', proxyApiLimiter, async (req, res) => {
    req.setTimeout(0);
    res.setTimeout(0);
    const targetRaw = req.header('x-morph-target-url')?.trim();
    const apiPath = (req.query.path as string | undefined) || '/api/health';
    if (!targetRaw) {
      res.status(400).json({detail: 'Missing server URL.'});
      return;
    }

    const baseUrl = parseExternalHttpUrl(targetRaw, false);
    if (!baseUrl) {
      res.status(400).json({detail: 'Invalid or blocked server URL.'});
      return;
    }

    const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
    let targetUrlObj: URL;
    try {
      targetUrlObj = new URL(cleanPath, baseUrl.origin);
    } catch {
      res.status(400).json({detail: 'Invalid Morph API path.'});
      return;
    }
    if (targetUrlObj.origin !== baseUrl.origin || !targetUrlObj.pathname.startsWith('/api/')) {
      res.status(400).json({detail: 'Invalid Morph API path.'});
      return;
    }

    const contentLengthRaw = req.header('content-length');
    if (contentLengthRaw) {
      const parsedLen = Number.parseInt(contentLengthRaw, 10);
      if (Number.isFinite(parsedLen) && parsedLen > maxProxyBodyBytes) {
        res.status(413).json({detail: 'Proxy istek gövdesi boyut sınırını aşıyor.'});
        return;
      }
    }

    try {
      await assertSafeUrl(targetUrlObj);
    } catch {
      res.status(403).json({detail: 'Blocked private or unsafe proxy target.'});
      return;
    }

    const headers: Record<string, string> = {};
    const token = req.header('x-morph-token');
    if (token) headers['X-Morph-Token'] = token;
    const contentType = req.header('content-type');
    if (contentType) headers['Content-Type'] = contentType;

    const controller = new AbortController();
    let bodyTooLarge = false;
    let upstreamTimedOut = false;
    const timeoutId = setTimeout(() => {
      upstreamTimedOut = true;
      controller.abort(new Error('UPSTREAM_TIMEOUT'));
    }, proxyTimeoutMs);

    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    try {
      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
      const init: RequestInit & {duplex?: 'half'} = {
        method: req.method,
        headers,
        signal: controller.signal,
      };
      if (hasBody) {
        let receivedBytes = 0;
        const byteCounter = new Transform({
          transform(chunk: Buffer | Uint8Array | string, _encoding, callback) {
            const chunkLen = typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.byteLength;
            receivedBytes += chunkLen;
            if (receivedBytes > maxProxyBodyBytes) {
              bodyTooLarge = true;
              const err = new Error('BODY_TOO_LARGE');
              controller.abort(err);
              callback(err);
              return;
            }
            callback(null, chunk);
          },
        });
        byteCounter.on('error', () => {
          // Handled via controller.abort / safeFetch rejection
        });
        req.pipe(byteCounter);
        init.body = Readable.toWeb(byteCounter) as unknown as BodyInit;
        init.duplex = 'half';
      }

      // Disallow cross-host / unsafe redirect hops; enforce assertSafeUrl on every hop
      const upstream = await safeFetch(targetUrlObj.toString(), init, hasBody ? 0 : 2);
      res.status(upstream.status);
      const upstreamCt = upstream.headers.get('content-type');
      if (upstreamCt) res.setHeader('Content-Type', upstreamCt);
      const upstreamLen = upstream.headers.get('content-length');
      if (upstreamLen) res.setHeader('Content-Length', upstreamLen);
      const disp = upstream.headers.get('content-disposition');
      if (disp) res.setHeader('Content-Disposition', disp);

      if (!upstream.body) {
        res.end();
        return;
      }

      pipeWebStreamToResponse(upstream.body, res);
    } catch (err) {
      if (!res.headersSent) {
        const errMsg = err instanceof Error ? err.message : '';
        if (bodyTooLarge || errMsg === 'BODY_TOO_LARGE') {
          res.status(413).json({detail: 'Proxy istek gövdesi boyut sınırını aşıyor.'});
        } else if (upstreamTimedOut || errMsg === 'UPSTREAM_TIMEOUT') {
          res.status(504).json({detail: 'Harici Morph sunucusu zaman aşımına uğradı.'});
        } else {
          res.status(502).json({detail: 'External Morph server unreachable.'});
        }
      }
    } finally {
      clearTimeout(timeoutId);
    }
  });

  // ============================================================================
  // SERVER-SIDE GEMINI AUTO-CAPTIONS & TRANSLATION (Free-Tier Compatible Models)
  // ============================================================================
  const getGeminiClient = () => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error(
        'GEMINI_API_KEY yapılandırılmamış. Lütfen Ayarlar > Secrets bölümünden API anahtarınızı kontrol edin.'
      );
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  };

  const LANGUAGE_NAMES: Record<string, string> = {
    auto: 'the exact spoken language in the audio',
    tr: 'Turkish (Türkçe)',
    en: 'English',
    de: 'German (Deutsch)',
    es: 'Spanish (Español)',
    fr: 'French (Français)',
    ru: 'Russian (Русский)',
    ar: 'Arabic (العربية)',
  };

  interface RawCaptionSegment {
    startSec: number;
    endSec: number;
    text: string;
  }

  const parseTimestampToSec = (raw: string): number | null => {
    const clean = raw.trim().replace(',', '.');
    const hms = clean.match(/^(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/);
    if (hms) {
      const h = Number(hms[1]) || 0;
      const m = Number(hms[2]) || 0;
      const s = Number(hms[3]) || 0;
      const ms = hms[4] ? Number(hms[4].padEnd(3, '0')) : 0;
      return Number((h * 3600 + m * 60 + s + ms / 1000).toFixed(3));
    }
    const msOnly = clean.match(/^(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?$/);
    if (msOnly) {
      const m = Number(msOnly[1]) || 0;
      const s = Number(msOnly[2]) || 0;
      const ms = msOnly[3] ? Number(msOnly[3].padEnd(3, '0')) : 0;
      return Number((m * 60 + s + ms / 1000).toFixed(3));
    }
    return null;
  };

  const parseTimestampedCaptionOutput = (
    rawText: string,
    maxDurationSec: number
  ): RawCaptionSegment[] => {
    const cleaned = rawText
      .replace(/```[a-z]*\n?/gi, '')
      .replace(/```/g, '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .trim();

    if (!cleaned) return [];

    const segments: RawCaptionSegment[] = [];

    // Pattern 1: Single-line "[00:01.20 --> 00:03.50] Text" or "00:01.2 - 00:03.5: Text"
    const lineRegex =
      /^\s*\[?(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*(?:-->|->|–|—|-)\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\]?\s*[:|-]?\s*(.+)$/;

    const lines = cleaned.split('\n');
    let i = 0;
    while (i < lines.length) {
      const line = lines[i].trim();
      if (!line) {
        i += 1;
        continue;
      }

      // Check SRT block style ("00:00:01,000 --> 00:00:03,000" followed by text lines)
      const srtTimeMatch = line.match(
        /^(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*$/
      );
      if (srtTimeMatch) {
        const s = parseTimestampToSec(srtTimeMatch[1]);
        const e = parseTimestampToSec(srtTimeMatch[2]);
        const textLines: string[] = [];
        i += 1;
        while (i < lines.length && lines[i].trim() !== '') {
          // Stop if next line is an SRT index followed by a timestamp
          if (
            /^\d+$/.test(lines[i].trim()) &&
            i + 1 < lines.length &&
            lines[i + 1].includes('-->')
          ) {
            break;
          }
          textLines.push(lines[i].trim());
          i += 1;
        }
        const body = textLines.join(' ').replace(/\s+/g, ' ').trim();
        if (s !== null && e !== null && body) {
          const clampedStart = Math.max(0, Math.min(maxDurationSec - 0.3, s));
          const clampedEnd = Math.max(clampedStart + 0.4, Math.min(maxDurationSec, e));
          segments.push({startSec: clampedStart, endSec: clampedEnd, text: body});
        }
        continue;
      }

      const inlineMatch = line.match(lineRegex);
      if (inlineMatch) {
        const s = parseTimestampToSec(inlineMatch[1]);
        const e = parseTimestampToSec(inlineMatch[2]);
        const body = inlineMatch[3].replace(/\s+/g, ' ').trim();
        if (s !== null && e !== null && body) {
          const clampedStart = Math.max(0, Math.min(maxDurationSec - 0.3, s));
          const clampedEnd = Math.max(clampedStart + 0.4, Math.min(maxDurationSec, e));
          segments.push({startSec: clampedStart, endSec: clampedEnd, text: body});
        }
      }
      i += 1;
    }

    return segments;
  };

  const alignPlainTranscriptToTimeline = (
    rawText: string,
    durationSec: number,
    maxWordsPerLine: number,
    speechWindows: Array<{startSec: number; endSec: number}>
  ): RawCaptionSegment[] => {
    const clean = rawText
      .replace(/```[\s\S]*?```/g, '')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return [];

    // Split by sentence punctuation first, then wrap into compact subtitle phrases
    const sentences = clean
      .split(/(?<=[.!?…])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const chunks: string[] = [];
    for (const sentence of sentences) {
      const words = sentence.split(/\s+/).filter(Boolean);
      if (words.length <= maxWordsPerLine) {
        chunks.push(sentence);
      } else {
        for (let idx = 0; idx < words.length; idx += maxWordsPerLine) {
          chunks.push(words.slice(idx, idx + maxWordsPerLine).join(' '));
        }
      }
    }
    if (chunks.length === 0) return [];

    const validWindows = speechWindows
      .filter(
        (w) =>
          typeof w?.startSec === 'number' &&
          typeof w?.endSec === 'number' &&
          w.endSec > w.startSec + 0.15
      )
      .sort((a, b) => a.startSec - b.startSec);

    const activeSpanWindows =
      validWindows.length > 0 ? validWindows : [{startSec: 0, endSec: Math.max(1, durationSec)}];

    const totalSpeechSec = activeSpanWindows.reduce(
      (sum, w) => sum + Math.max(0.2, w.endSec - w.startSec),
      0
    );
    const totalChars = chunks.reduce((sum, c) => sum + Math.max(4, c.length), 0);

    // Map cumulative speech offset into real wall-clock time across speech windows
    const speechOffsetToRealSec = (offsetSec: number): number => {
      let acc = 0;
      for (const w of activeSpanWindows) {
        const wDur = Math.max(0.2, w.endSec - w.startSec);
        if (offsetSec <= acc + wDur) {
          return w.startSec + (offsetSec - acc);
        }
        acc += wDur;
      }
      const last = activeSpanWindows[activeSpanWindows.length - 1];
      return Math.min(durationSec, last.endSec);
    };

    const segments: RawCaptionSegment[] = [];
    let cursorSpeechSec = 0;
    for (const chunk of chunks) {
      const share = (Math.max(4, chunk.length) / totalChars) * totalSpeechSec;
      const startSec = Number(speechOffsetToRealSec(cursorSpeechSec).toFixed(3));
      cursorSpeechSec += share;
      const endSec = Number(
        Math.max(startSec + 0.45, Math.min(durationSec, speechOffsetToRealSec(cursorSpeechSec))).toFixed(3)
      );
      segments.push({startSec, endSec, text: chunk});
    }
    return segments;
  };

  const formatGeminiRouteError = (err: unknown): {status: number; detail: string} => {
    const rawMsg = err instanceof Error ? err.message : String(err || 'Bilinmeyen sunucu hatası');
    const lower = rawMsg.toLowerCase();
    if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
      return {
        status: 403,
        detail:
          'API anahtarı geçersiz veya yetkisiz. Lütfen Ayarlar > Secrets panelinden Gemini API anahtarınızı kontrol edin.',
      };
    }
    if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
      return {
        status: 429,
        detail:
          'Ücretsiz API kullanım kotası geçici olarak doldu. Biraz bekleyip tekrar deneyebilir veya Ayarlar > Secrets panelinden faturalandırmalı bir anahtar seçebilirsiniz.',
      };
    }
    if (lower.includes('gemini_api_key')) {
      return {
        status: 503,
        detail:
          'GEMINI_API_KEY yapılandırılmamış. Lütfen Ayarlar > Secrets panelinden API anahtarınızı kontrol edin.',
      };
    }
    return {
      status: 502,
      detail: 'Yapay zekâ servisi şu an yanıt veremiyor. Lütfen kısa süre sonra tekrar deneyin.',
    };
  };

  app.post('/api/captions/transcribe', aiCaptionLimiter, express.json({limit: '25mb'}), async (req, res) => {
    try {
      const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'audio/wav';
      const durationSec = Math.max(0.5, Number(req.body?.durationSec) || 10);
      const language = typeof req.body?.language === 'string' ? req.body.language.trim() : 'auto';
      const density = req.body?.density === 'short' ? 'short' : 'standard';
      const speechWindows = Array.isArray(req.body?.speechWindows) ? req.body.speechWindows : [];

      if (!audioBase64) {
        res.status(400).json({detail: 'Ses verisi boş gönderildi.'});
        return;
      }

      const maxWords = density === 'short' ? 4 : 9;
      const langDesc = LANGUAGE_NAMES[language] || LANGUAGE_NAMES.auto;
      const ai = getGeminiClient();

      const prompt = [
        `Transcribe the spoken speech in this audio (${durationSec.toFixed(1)} seconds long) accurately in ${langDesc}.`,
        `Output ONLY valid SRT subtitle blocks with accurate timestamps matching when each phrase is actually spoken.`,
        `Keep each subtitle short and readable (maximum ${maxWords} words per block).`,
        `Do not add commentary, speaker labels unless clearly needed, or markdown code fences.`,
        `If there is no speech at all, output: NO_SPEECH`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {text: prompt},
          ],
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText || /^no_speech$/i.test(rawText)) {
        res.status(200).json({segments: [], rawText: ''});
        return;
      }

      let segments = parseTimestampedCaptionOutput(rawText, durationSec);

      // If transcription returned clean prose without SRT timestamps, align accurately to detected speech windows
      if (segments.length === 0) {
        segments = alignPlainTranscriptToTimeline(rawText, durationSec, maxWords, speechWindows);
      }

      res.status(200).json({segments, rawText});
    } catch (err) {
      const {status, detail} = formatGeminiRouteError(err);
      res.status(status).json({detail});
    }
  });

  app.post('/api/captions/translate', aiCaptionLimiter, express.json({limit: '2mb'}), async (req, res) => {
    try {
      const rawSegments = Array.isArray(req.body?.segments) ? req.body.segments : [];
      const targetLanguage =
        typeof req.body?.targetLanguage === 'string' ? req.body.targetLanguage.trim() : 'en';

      const cleanSegments = rawSegments
        .filter(
          (item: unknown): item is {id: string; text: string} =>
            Boolean(item) &&
            typeof (item as {id?: unknown}).id === 'string' &&
            typeof (item as {text?: unknown}).text === 'string' &&
            (item as {text: string}).text.trim().length > 0
        )
        .slice(0, 250);

      if (cleanSegments.length === 0) {
        res.status(400).json({detail: 'Çevrilecek altyazı bulunamadı.'});
        return;
      }

      const targetLangDesc = LANGUAGE_NAMES[targetLanguage] || targetLanguage;
      const ai = getGeminiClient();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Translate the following video subtitle items naturally into ${targetLangDesc}. Keep each translated line concise so it fits cleanly on screen as a subtitle, and preserve every item's exact "id".\n\n${JSON.stringify(cleanSegments)}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: {type: Type.STRING},
                text: {type: Type.STRING},
              },
              required: ['id', 'text'],
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '[]').trim()) as Array<{
        id: string;
        text: string;
      }>;
      res.status(200).json({translations: Array.isArray(parsed) ? parsed : []});
    } catch (err) {
      const {status, detail} = formatGeminiRouteError(err);
      res.status(status).json({detail});
    }
  });

  if (!isProd) {
    let viteServer: import('vite').ViteDevServer | null = null;
    const viteReady = (async () => {
      const {createServer: createViteServer} = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
        },
        appType: 'spa',
      });
      viteServer = vite;
      return vite;
    })();
    viteReady.catch((err) => {
      console.error('[server] Vite init error:', err);
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const vite = viteServer ?? (await viteReady);
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code.replace(
          /createConnection:\s*\(\)\s*=>\s*new WebSocket\([^)]+\)/g,
          'createConnection: () => ({ readyState: 1, OPEN: 1, addEventListener() {}, send() {}, close() {} })'
        );
        res.setHeader('Content-Type', 'application/javascript');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use((req, res, next) => {
      if (!req.path.startsWith('/api/')) {
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
      }
      next();
    });
    app.use((req, res, next) => {
      if (viteServer) {
        viteServer.middlewares(req, res, next);
        return;
      }
      viteReady
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res) => {
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
          res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        },
      })
    );
    app.get('*', (req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        if (!req.path.startsWith('/api/')) {
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
          res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
        }
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build missing');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Morph listening on http://0.0.0.0:${PORT}`);
  });
}

const isDirectEntry = Boolean(process.argv[1] && path.resolve(process.argv[1]) === __filename);
if (isDirectEntry) {
  startServer().catch((err) => {
    console.error('[server] Fatal startup error:', err);
    process.exit(1);
  });
}
