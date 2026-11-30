import {CapacitorHttp} from '@capacitor/core';
import {BROWSER_USER_AGENT} from './mediaUrlResolver';
import {isNativeApp} from './nativeBridge';

export interface LinkMediaMeta {
  url: string;
  title: string;
  author: string;
  platform: string;
  thumbnailUrl?: string;
  durationSec?: number;
  directMime?: string;
  directBytes?: number;
  videoId?: string;
}

export interface SponsorBlockSegment {
  category: string;
  startSec: number;
  endSec: number;
}

export interface SniffedMediaItem {
  url: string;
  kind: 'video' | 'audio' | 'stream' | 'image';
  ext: string;
  label: string;
  referer?: string;
  frameUrl?: string;
  sourceFrame?: string;
  sizeBytes?: number;
  durationSec?: number;
  resolution?: string;
}

export interface SniffMediaOptions {
  followIframes?: boolean;
  useNativeFetch?: boolean;
  referer?: string;
  userAgent?: string;
  onStatus?: (msg: string) => void;
}

export interface DownloadHistoryEntry {
  id: string;
  url: string;
  title: string;
  platform: string;
  format: string;
  quality?: string;
  thumbnailUrl?: string;
  createdAt: number;
}

export interface DownloadQueueItem {
  id: string;
  url: string;
  title?: string;
  format: 'video' | 'audio' | 'thumbnail';
  quality: string;
  selected: boolean;
  status: 'pending' | 'downloading' | 'done' | 'error';
  error?: string;
}

export const DL_HISTORY_KEY = 'morph_dl_history_v1';
export const DL_QUEUE_KEY = 'morph_dl_queue_v1';
export const DL_COOKIE_KEY = 'morph_dl_cookies_v1';

export function detectPlatformFromUrl(rawUrl: string): {platform: string; videoId?: string} {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      return {platform: 'YouTube', videoId: u.pathname.replace(/^\//, '').split('/')[0] || undefined};
    }
    if (host.includes('youtube.com') || host.includes('music.youtube.com')) {
      const v =
        u.searchParams.get('v') ||
        u.pathname.match(/\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{6,15})/)?.[1] ||
        undefined;
      return {platform: host.includes('music.') ? 'YouTube Music' : 'YouTube', videoId: v};
    }
    if (host.includes('instagram.com')) return {platform: 'Instagram'};
    if (host.includes('tiktok.com')) return {platform: 'TikTok'};
    if (host === 'x.com' || host.includes('twitter.com')) return {platform: 'X / Twitter'};
    if (host.includes('vimeo.com')) return {platform: 'Vimeo'};
    if (host.includes('soundcloud.com')) return {platform: 'SoundCloud'};
    if (host.includes('reddit.com') || host === 'redd.it') return {platform: 'Reddit'};
    if (host.includes('facebook.com') || host === 'fb.watch') return {platform: 'Facebook'};
    if (host.includes('twitch.tv')) return {platform: 'Twitch'};
    if (host.includes('spotify.com')) return {platform: 'Spotify'};
    if (host.includes('pinterest.')) return {platform: 'Pinterest'};
    return {platform: host};
  } catch {
    return {platform: 'Web'};
  }
}

export type SmartPlatformId =
  | 'youtube'
  | 'youtube_music'
  | 'instagram'
  | 'tiktok'
  | 'twitter'
  | 'spotify'
  | 'soundcloud'
  | 'reddit'
  | 'pinterest'
  | 'facebook'
  | 'vimeo'
  | 'twitch'
  | 'dailymotion'
  | 'cloud'
  | 'direct_video'
  | 'direct_audio'
  | 'direct_image'
  | 'direct_file'
  | 'web';

export type SmartContentKind =
  | 'video'
  | 'short'
  | 'audio'
  | 'image'
  | 'playlist'
  | 'story'
  | 'live'
  | 'post'
  | 'file';

export interface SmartLinkAnalysis {
  valid: boolean;
  normalizedUrl: string;
  platformId: SmartPlatformId;
  platformName: string;
  contentKind: SmartContentKind;
  contentTypeTr: string;
  contentTypeEn: string;
  accentHex: string;
  suggestedFormat: 'video' | 'audio' | 'thumbnail';
  badgeText?: string;
  videoId?: string;
  host: string;
  hintTr?: string;
  hintEn?: string;
}

export function analyzeSmartLink(rawInput: string): SmartLinkAnalysis | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length < 4) return null;

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed)
      ? `https://${trimmed}`
      : '';
  if (!candidate) return null;

  let u: URL;
  try {
    u = new URL(candidate);
    if (!u.hostname.includes('.')) return null;
  } catch {
    return null;
  }

  const host = u.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./, '');
  const path = u.pathname.toLowerCase();
  const normalizedUrl = u.toString();

  // 1. Direct media / file extensions
  const extMatch = path.match(/\.([a-z0-9]{2,5})$/i);
  const ext = extMatch?.[1]?.toLowerCase() || '';
  if (['mp4', 'webm', 'mov', 'mkv', 'm4v', 'avi', 'm3u8', 'mpd'].includes(ext)) {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'direct_video',
      platformName: host,
      contentKind: 'video',
      contentTypeTr: ext === 'm3u8' || ext === 'mpd' ? 'Canlı / HLS Akışı' : `Doğrudan Video (${ext.toUpperCase()})`,
      contentTypeEn: ext === 'm3u8' || ext === 'mpd' ? 'HLS / DASH Stream' : `Direct Video (${ext.toUpperCase()})`,
      accentHex: '#38BDF8',
      suggestedFormat: 'video',
      badgeText: ext.toUpperCase(),
      host,
    };
  }
  if (['mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac', 'opus'].includes(ext)) {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'direct_audio',
      platformName: host,
      contentKind: 'audio',
      contentTypeTr: `Doğrudan Ses (${ext.toUpperCase()})`,
      contentTypeEn: `Direct Audio (${ext.toUpperCase()})`,
      accentHex: '#34D399',
      suggestedFormat: 'audio',
      badgeText: ext.toUpperCase(),
      host,
    };
  }
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'svg'].includes(ext)) {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'direct_image',
      platformName: host,
      contentKind: 'image',
      contentTypeTr: `Doğrudan Görsel (${ext.toUpperCase()})`,
      contentTypeEn: `Direct Image (${ext.toUpperCase()})`,
      accentHex: '#F472B6',
      suggestedFormat: 'thumbnail',
      badgeText: ext.toUpperCase(),
      host,
    };
  }
  if (['pdf', 'zip', 'rar', '7z', 'docx', 'xlsx', 'pptx', 'txt', 'apk'].includes(ext)) {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'direct_file',
      platformName: host,
      contentKind: 'file',
      contentTypeTr: `Doğrudan Dosya (${ext.toUpperCase()})`,
      contentTypeEn: `Direct File (${ext.toUpperCase()})`,
      accentHex: '#A78BFA',
      suggestedFormat: 'video',
      badgeText: ext.toUpperCase(),
      host,
    };
  }

  // 2. YouTube & YouTube Music
  if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com') {
    const isMusic = host === 'music.youtube.com';
    const videoId =
      host === 'youtu.be'
        ? u.pathname.replace(/^\//, '').split('/')[0] || undefined
        : u.searchParams.get('v') ||
          u.pathname.match(/\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{6,15})/)?.[1] ||
          undefined;
    if (isMusic) {
      return {
        valid: true,
        normalizedUrl,
        platformId: 'youtube_music',
        platformName: 'YouTube Music',
        contentKind: 'audio',
        contentTypeTr: u.searchParams.has('list') && !videoId ? 'Müzik Listesi' : 'Müzik Parçası',
        contentTypeEn: u.searchParams.has('list') && !videoId ? 'Music Playlist' : 'Music Track',
        accentHex: '#FF0033',
        suggestedFormat: 'audio',
        badgeText: 'MUSIC',
        videoId,
        host,
      };
    }
    if (path.includes('/shorts/')) {
      return {
        valid: true,
        normalizedUrl,
        platformId: 'youtube',
        platformName: 'YouTube',
        contentKind: 'short',
        contentTypeTr: 'Shorts Videosu',
        contentTypeEn: 'YouTube Shorts',
        accentHex: '#FF0033',
        suggestedFormat: 'video',
        badgeText: 'SHORTS',
        videoId,
        host,
      };
    }
    if (path.includes('/live/')) {
      return {
        valid: true,
        normalizedUrl,
        platformId: 'youtube',
        platformName: 'YouTube',
        contentKind: 'live',
        contentTypeTr: 'Canlı Yayın / Kayıt',
        contentTypeEn: 'Live Stream / VOD',
        accentHex: '#FF0033',
        suggestedFormat: 'video',
        badgeText: 'LIVE',
        videoId,
        host,
      };
    }
    if (path.includes('/playlist') || (u.searchParams.has('list') && !videoId)) {
      return {
        valid: true,
        normalizedUrl,
        platformId: 'youtube',
        platformName: 'YouTube',
        contentKind: 'playlist',
        contentTypeTr: 'Oynatma Listesi',
        contentTypeEn: 'Playlist',
        accentHex: '#FF0033',
        suggestedFormat: 'video',
        badgeText: 'LIST',
        videoId,
        host,
      };
    }
    return {
      valid: true,
      normalizedUrl,
      platformId: 'youtube',
      platformName: 'YouTube',
      contentKind: 'video',
      contentTypeTr: 'Video',
      contentTypeEn: 'Video',
      accentHex: '#FF0033',
      suggestedFormat: 'video',
      badgeText: 'HD',
      videoId,
      host,
    };
  }

  // 3. Instagram
  if (host === 'instagram.com' || host === 'instagr.am' || host.endsWith('.instagram.com')) {
    if (path.includes('/reel/') || path.includes('/reels/') || path.includes('/share/reel/')) {
      return {
        valid: true,
        normalizedUrl,
        platformId: 'instagram',
        platformName: 'Instagram',
        contentKind: 'short',
        contentTypeTr: 'Reels Videosu',
        contentTypeEn: 'Instagram Reels',
        accentHex: '#E1306C',
        suggestedFormat: 'video',
        badgeText: 'REELS',
        host,
      };
    }
    if (path.includes('/stories/')) {
      return {
        valid: true,
        normalizedUrl,
        platformId: 'instagram',
        platformName: 'Instagram',
        contentKind: 'story',
        contentTypeTr: 'Hikaye (Story)',
        contentTypeEn: 'Story',
        accentHex: '#E1306C',
        suggestedFormat: 'video',
        badgeText: 'STORY',
        host,
        hintTr: 'Hikayeler hesap girişi veya yedek indirici (Cobalt/çerez) gerektirebilir.',
        hintEn: 'Stories may require login cookies or a backup engine.',
      };
    }
    if (path.includes('/tv/')) {
      return {
        valid: true,
        normalizedUrl,
        platformId: 'instagram',
        platformName: 'Instagram',
        contentKind: 'video',
        contentTypeTr: 'IGTV Videosu',
        contentTypeEn: 'IGTV Video',
        accentHex: '#E1306C',
        suggestedFormat: 'video',
        badgeText: 'IGTV',
        host,
      };
    }
    return {
      valid: true,
      normalizedUrl,
      platformId: 'instagram',
      platformName: 'Instagram',
      contentKind: 'post',
      contentTypeTr: path.includes('/p/') || path.includes('/share/') ? 'Gönderi (Video / Fotoğraf)' : 'Instagram İçeriği',
      contentTypeEn: path.includes('/p/') || path.includes('/share/') ? 'Post (Video / Photo)' : 'Instagram Content',
      accentHex: '#E1306C',
      suggestedFormat: 'video',
      badgeText: 'POST',
      host,
    };
  }

  // 4. TikTok
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    const isPhoto = path.includes('/photo/');
    return {
      valid: true,
      normalizedUrl,
      platformId: 'tiktok',
      platformName: 'TikTok',
      contentKind: isPhoto ? 'image' : 'short',
      contentTypeTr: isPhoto ? 'Fotoğraf Slaytı' : 'Kısa Video (Filigransız)',
      contentTypeEn: isPhoto ? 'Photo Slideshow' : 'Short Video (No Watermark)',
      accentHex: '#25F4EE',
      suggestedFormat: isPhoto ? 'thumbnail' : 'video',
      badgeText: isPhoto ? 'SLIDE' : 'VIDEO',
      host,
    };
  }

  // 5. X / Twitter
  if (host === 'x.com' || host === 'twitter.com' || host === 'fxtwitter.com' || host === 'vxtwitter.com') {
    const isSpace = path.includes('/spaces/');
    return {
      valid: true,
      normalizedUrl,
      platformId: 'twitter',
      platformName: 'X (Twitter)',
      contentKind: isSpace ? 'audio' : 'post',
      contentTypeTr: isSpace ? 'Sesli Alan (Space)' : 'Gönderi / Video',
      contentTypeEn: isSpace ? 'Audio Space' : 'Post / Video',
      accentHex: '#94A3B8',
      suggestedFormat: isSpace ? 'audio' : 'video',
      badgeText: isSpace ? 'SPACE' : 'MEDIA',
      host,
    };
  }

  // 6. Spotify
  if (host === 'spotify.com' || host.endsWith('.spotify.com')) {
    const isPodcast = path.includes('/episode/') || path.includes('/show/');
    const isPlaylist = path.includes('/playlist/') || path.includes('/album/');
    return {
      valid: true,
      normalizedUrl,
      platformId: 'spotify',
      platformName: 'Spotify',
      contentKind: isPlaylist ? 'playlist' : 'audio',
      contentTypeTr: isPodcast ? 'Podcast Bölümü' : isPlaylist ? 'Albüm / Çalma Listesi' : 'Müzik Parçası',
      contentTypeEn: isPodcast ? 'Podcast Episode' : isPlaylist ? 'Album / Playlist' : 'Music Track',
      accentHex: '#1DB954',
      suggestedFormat: 'audio',
      badgeText: 'AUDIO',
      host,
    };
  }

  // 7. SoundCloud
  if (host === 'soundcloud.com' || host.endsWith('.soundcloud.com')) {
    const isSet = path.includes('/sets/');
    return {
      valid: true,
      normalizedUrl,
      platformId: 'soundcloud',
      platformName: 'SoundCloud',
      contentKind: isSet ? 'playlist' : 'audio',
      contentTypeTr: isSet ? 'Çalma Listesi' : 'Ses Parçası',
      contentTypeEn: isSet ? 'Playlist' : 'Audio Track',
      accentHex: '#FF5500',
      suggestedFormat: 'audio',
      badgeText: 'AUDIO',
      host,
    };
  }

  // 8. Reddit
  if (host === 'reddit.com' || host.endsWith('.reddit.com') || host === 'redd.it' || host === 'v.redd.it') {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'reddit',
      platformName: 'Reddit',
      contentKind: host === 'v.redd.it' ? 'video' : 'post',
      contentTypeTr: host === 'v.redd.it' ? 'Reddit Videosu' : 'Gönderi / Medya',
      contentTypeEn: host === 'v.redd.it' ? 'Reddit Video' : 'Post / Media',
      accentHex: '#FF4500',
      suggestedFormat: 'video',
      badgeText: 'POST',
      host,
    };
  }

  // 9. Pinterest
  if (host.includes('pinterest.') || host === 'pin.it') {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'pinterest',
      platformName: 'Pinterest',
      contentKind: 'image',
      contentTypeTr: 'Pin (Görsel / Video)',
      contentTypeEn: 'Pin (Image / Video)',
      accentHex: '#E60023',
      suggestedFormat: 'thumbnail',
      badgeText: 'PIN',
      host,
    };
  }

  // 10. Facebook
  if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.watch') {
    const isReel = path.includes('/reel/');
    return {
      valid: true,
      normalizedUrl,
      platformId: 'facebook',
      platformName: 'Facebook',
      contentKind: isReel ? 'short' : 'video',
      contentTypeTr: isReel ? 'Facebook Reels' : 'Facebook Videosu',
      contentTypeEn: isReel ? 'Facebook Reels' : 'Facebook Video',
      accentHex: '#1877F2',
      suggestedFormat: 'video',
      badgeText: isReel ? 'REELS' : 'VIDEO',
      host,
    };
  }

  // 11. Vimeo
  if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'vimeo',
      platformName: 'Vimeo',
      contentKind: 'video',
      contentTypeTr: 'HD Video',
      contentTypeEn: 'HD Video',
      accentHex: '#1AB7EA',
      suggestedFormat: 'video',
      badgeText: 'HD',
      host,
    };
  }

  // 12. Twitch
  if (host === 'twitch.tv' || host.endsWith('.twitch.tv')) {
    const isClip = host.startsWith('clips.') || path.includes('/clip/');
    return {
      valid: true,
      normalizedUrl,
      platformId: 'twitch',
      platformName: 'Twitch',
      contentKind: isClip ? 'short' : path.includes('/videos/') ? 'video' : 'live',
      contentTypeTr: isClip ? 'Twitch Klibi' : path.includes('/videos/') ? 'Yayın Kaydı (VOD)' : 'Canlı Yayın',
      contentTypeEn: isClip ? 'Twitch Clip' : path.includes('/videos/') ? 'Stream VOD' : 'Live Stream',
      accentHex: '#9146FF',
      suggestedFormat: 'video',
      badgeText: isClip ? 'CLIP' : 'VOD',
      host,
    };
  }

  // 13. Dailymotion
  if (host === 'dailymotion.com' || host === 'dai.ly') {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'dailymotion',
      platformName: 'Dailymotion',
      contentKind: 'video',
      contentTypeTr: 'Video',
      contentTypeEn: 'Video',
      accentHex: '#0066DC',
      suggestedFormat: 'video',
      badgeText: 'VIDEO',
      host,
    };
  }

  // 14. Cloud storage links (Google Drive, Dropbox)
  if (host === 'drive.google.com' || host === 'dropbox.com' || host.endsWith('.dropbox.com')) {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'cloud',
      platformName: host.includes('google') ? 'Google Drive' : 'Dropbox',
      contentKind: 'file',
      contentTypeTr: 'Paylaşılan Bulut Dosyası',
      contentTypeEn: 'Shared Cloud File',
      accentHex: '#38BDF8',
      suggestedFormat: 'video',
      badgeText: 'CLOUD',
      host,
    };
  }

  // 15. Generic web link
  return {
    valid: true,
    normalizedUrl,
    platformId: 'web',
    platformName: host,
    contentKind: 'video',
    contentTypeTr: 'Web Medya Bağlantısı',
    contentTypeEn: 'Web Media Link',
    accentHex: '#818CF8',
    suggestedFormat: 'video',
    host,
  };
}

export function isSupportedMediaUrl(text: string): boolean {
  const trimmed = text.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return false;
  return /(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|twitter\.com|x\.com|vimeo\.com|soundcloud\.com|reddit\.com|redd\.it|facebook\.com|fb\.watch|twitch\.tv|dailymotion\.com|pinterest\.|\.(mp4|webm|m3u8|mpd|mp3|m4a|wav|ogg|mov|mkv)(\?|$))/i.test(
    trimmed
  );
}

export function estimateSizeByQuality(quality: string, durationSec = 240): number {
  const sec = Math.max(15, durationSec);
  const kbpsMap: Record<string, number> = {
    '2160p': 22000,
    '1440p': 12000,
    '1080p60': 7800,
    '1080p': 4800,
    '720p': 2400,
    '480p': 1100,
    '360p': 650,
    mp3_320: 320,
    mp3_192: 192,
    opus_160: 160,
    m4a_256: 256,
    flac: 950,
  };
  const kbps = kbpsMap[quality] ?? 3200;
  return Math.round((kbps * 1000 * sec) / 8);
}

export async function fetchLinkMediaMeta(rawUrl: string, signal?: AbortSignal): Promise<LinkMediaMeta | null> {
  const url = rawUrl.trim();
  if (!/^https?:\/\/\S+/i.test(url)) return null;
  const {platform, videoId} = detectPlatformFromUrl(url);

  // Direct file probe
  if (/\.(mp4|webm|mov|mkv|mp3|m4a|wav|ogg|flac|m3u8|jpg|jpeg|png|webp)(\?|$)/i.test(url)) {
    const fileName = decodeURIComponent(url.split('?')[0].split('/').pop() || 'media');
    let directBytes: number | undefined;
    let directMime: string | undefined;
    try {
      const head = await fetch(url, {method: 'HEAD', signal});
      if (head.ok) {
        const len = Number(head.headers.get('content-length') || '0');
        if (len > 0) directBytes = len;
        directMime = head.headers.get('content-type') || undefined;
      }
    } catch {
      // CORS may block HEAD; keep filename fallback
    }
    return {
      url,
      title: fileName,
      author: platform,
      platform: 'Direct Link',
      directBytes,
      directMime,
    };
  }

  // Try noembed (CORS-friendly aggregator for YouTube, Vimeo, SoundCloud, TikTok, Reddit, Flickr)
  try {
    const res = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(url)}`, {signal});
    if (res.ok) {
      const data = (await res.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
        provider_name?: string;
        error?: string;
      };
      if (!data.error && (data.title || data.thumbnail_url)) {
        return {
          url,
          title: data.title || url,
          author: data.author_name || data.provider_name || platform,
          platform: data.provider_name || platform,
          thumbnailUrl:
            data.thumbnail_url ||
            (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined),
          videoId,
        };
      }
    }
  } catch {
    // fallback below
  }

  if (videoId) {
    return {
      url,
      title: `YouTube Video (${videoId})`,
      author: 'YouTube',
      platform,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      videoId,
    };
  }

  return {
    url,
    title: url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 72),
    author: platform,
    platform,
  };
}

export async function fetchSponsorBlockSegments(
  videoId: string,
  categories: string[] = ['sponsor', 'intro', 'outro', 'interaction', 'selfpromo'],
  signal?: AbortSignal
): Promise<SponsorBlockSegment[]> {
  if (!videoId) return [];
  try {
    const cats = encodeURIComponent(JSON.stringify(categories));
    const res = await fetch(
      `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${cats}`,
      {signal}
    );
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{category: string; segment: [number, number]}>;
    if (!Array.isArray(data)) return [];
    return data
      .filter((s) => Array.isArray(s.segment) && s.segment.length === 2)
      .map((s) => ({
        category: s.category,
        startSec: s.segment[0],
        endSec: s.segment[1],
      }));
  } catch {
    return [];
  }
}

export function extractMediaUrlsFromText(rawText: string, baseUrl?: string): SniffedMediaItem[] {
  const found = new Map<string, SniffedMediaItem>();
  const pattern =
    /(?:https?:\/\/|\/\/|\/)[^\s"'<>`()\\]+?\.(?:m3u8|mpd|mp4|webm|mov|mkv|mp3|m4a|ogg|wav|flac|aac|opus|webp|jpg|jpeg|png)(?:\?[^\s"'<>`()\\]*)?/gi;

  const matches = rawText.match(pattern) ?? [];
  for (const raw of matches) {
    let resolved = raw.replace(/\\u002F/gi, '/').replace(/\\\//g, '/');
    try {
      if (resolved.startsWith('//')) resolved = `https:${resolved}`;
      else if (resolved.startsWith('/') && baseUrl) resolved = new URL(resolved, baseUrl).href;
      if (!/^https?:\/\//i.test(resolved)) continue;
      const cleanPath = resolved.split('?')[0].toLowerCase();
      const ext = cleanPath.split('.').pop() || 'bin';
      let kind: SniffedMediaItem['kind'] = 'video';
      if (ext === 'm3u8' || ext === 'mpd') kind = 'stream';
      else if (['mp3', 'm4a', 'ogg', 'wav', 'flac', 'aac', 'opus'].includes(ext)) kind = 'audio';
      else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) kind = 'image';
      const filePart = decodeURIComponent(resolved.split('?')[0].split('/').pop() || resolved);
      if (!found.has(resolved)) {
        found.set(resolved, {
          url: resolved,
          kind,
          ext: ext.toUpperCase(),
          label: filePart.slice(0, 64),
        });
      }
    } catch {
      // ignore invalid URL fragment
    }
  }

  // Sort streams/videos/audio before images
  const order: Record<SniffedMediaItem['kind'], number> = {stream: 0, video: 1, audio: 2, image: 3};
  return Array.from(found.values()).sort((a, b) => order[a.kind] - order[b.kind]);
}

const IFRAME_SKIP_RE =
  /(?:googlesyndication|doubleclick|google-analytics|googletagmanager|facebook\.com\/plugins|platform\.twitter|disqus\.com|recaptcha|hcaptcha|turnstile|ads\.|adservice\.)/i;

function extractIframeUrls(rawHtml: string, baseUrl: string): string[] {
  const out = new Set<string>();
  const addCandidate = (raw: string) => {
    const cleaned = raw.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').trim();
    if (!cleaned || cleaned.startsWith('about:') || cleaned.startsWith('javascript:') || cleaned.startsWith('data:')) {
      return;
    }
    try {
      const resolved = cleaned.startsWith('//')
        ? `https:${cleaned}`
        : new URL(cleaned, baseUrl).href;
      if (!/^https?:\/\//i.test(resolved)) return;
      if (IFRAME_SKIP_RE.test(resolved)) return;
      out.add(resolved);
    } catch {
      // ignore invalid URL
    }
  };

  const iframeTagRe = /<iframe\b[^>]*\b(?:src|data-src|data-lazy-src)=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = iframeTagRe.exec(rawHtml)) !== null) {
    addCandidate(m[1]);
  }

  const embedJsonRe =
    /(?:embedUrl|player_url|iframeSrc|iframe_url|videoUrl|file|src)\s*[:=]\s*["']((?:https?:)?\\?\/\\?\/[^"']+)["']/gi;
  while ((m = embedJsonRe.exec(rawHtml)) !== null) {
    addCandidate(m[1]);
  }

  // Decode base64-obfuscated embed URLs: atob("aHR0cHM6Ly...")
  const atobRe = /atob\(\s*["']([A-Za-z0-9+/=]{16,400})["']\s*\)/gi;
  while ((m = atobRe.exec(rawHtml)) !== null) {
    try {
      const decoded = atob(m[1]);
      if (/^https?:\/\//i.test(decoded)) addCandidate(decoded);
    } catch {
      // ignore invalid base64
    }
  }

  return Array.from(out).slice(0, 6);
}

async function fetchHtmlForSniffer(
  targetUrl: string,
  opts: {referer?: string; userAgent?: string; useNativeFetch?: boolean; signal?: AbortSignal; onStatus?: (msg: string) => void}
): Promise<string> {
  const ua = opts.userAgent?.trim() || BROWSER_USER_AGENT;
  const headers: Record<string, string> = {'User-Agent': ua};
  if (opts.referer?.trim()) {
    headers['Referer'] = opts.referer.trim();
  }
  const isCf = (status: number, body: string) =>
    (status === 403 || status === 503) &&
    /cf-browser-verification|challenge-platform|just a moment|__cf_chl_/i.test(body);

  if (isNativeApp() && opts.useNativeFetch !== false) {
    try {
      const res = await CapacitorHttp.get({
        url: targetUrl,
        headers,
        connectTimeout: 10_000,
        readTimeout: 10_000,
        responseType: 'text',
      });
      const text = typeof res.data === 'string' ? res.data : '';
      if (isCf(res.status, text)) {
        opts.onStatus?.('Cloudflare doğrulaması algılandı — "Tarayıcıda Aç & Yakala" gerekli.');
        return '';
      }
      if (res.status >= 200 && res.status < 400 && text.length > 40) {
        return text;
      }
    } catch {
      // fall through to fetch/CORS proxies
    }
  }

  const candidates = [
    targetUrl,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`,
  ];

  for (const endpoint of candidates) {
    if (opts.signal?.aborted) break;
    try {
      const res = await fetch(endpoint, {
        signal: opts.signal,
        headers: endpoint === targetUrl && opts.referer?.trim() ? {Referer: opts.referer.trim()} : undefined,
      });
      const text = await res.text().catch(() => '');
      if (isCf(res.status, text)) {
        opts.onStatus?.('Cloudflare doğrulaması algılandı — "Tarayıcıda Aç & Yakala" gerekli.');
        return '';
      }
      if (res.ok && text && text.length > 40) {
        return text;
      }
    } catch {
      // try next CORS fallback
    }
  }
  return '';
}

export async function sniffMediaStreams(
  input: string,
  signal?: AbortSignal,
  options?: SniffMediaOptions
): Promise<SniffedMediaItem[]> {
  const trimmed = input.trim();
  if (!trimmed) return [];

  // If user pasted HTML or multiple lines, parse directly first
  if (!/^https?:\/\/\S+$/i.test(trimmed)) {
    const directItems = extractMediaUrlsFromText(trimmed);
    if (options?.referer?.trim()) {
      return directItems.map((i) => ({...i, referer: options.referer?.trim()}));
    }
    return directItems;
  }

  // If it's already a direct media link, return it right away
  const direct = extractMediaUrlsFromText(trimmed);
  if (direct.length > 0 && direct[0].url === trimmed) {
    return direct.map((i) => ({...i, referer: options?.referer?.trim() || undefined}));
  }

  const followIframes = options?.followIframes !== false;
  const collected = new Map<string, SniffedMediaItem>();
  const addItems = (items: SniffedMediaItem[], referer?: string, sourceFrame?: string) => {
    for (const item of items) {
      if (!collected.has(item.url)) {
        collected.set(item.url, {
          ...item,
          referer: referer || item.referer,
          sourceFrame: sourceFrame || item.sourceFrame,
        });
      }
    }
  };

  const visited = new Set<string>([trimmed]);
  options?.onStatus?.('Ana sayfa taranıyor…');
  const rootHtml = await fetchHtmlForSniffer(trimmed, {
    referer: options?.referer,
    userAgent: options?.userAgent,
    useNativeFetch: options?.useNativeFetch,
    signal,
    onStatus: options?.onStatus,
  });

  if (!rootHtml) {
    return direct;
  }

  addItems(extractMediaUrlsFromText(rootHtml, trimmed), options?.referer?.trim() || trimmed, 'Ana Sayfa');

  if (followIframes && !signal?.aborted) {
    const level1Frames = extractIframeUrls(rootHtml, trimmed).filter((u) => !visited.has(u));
    for (const frameUrl of level1Frames) {
      if (signal?.aborted) break;
      visited.add(frameUrl);
      let frameHost = 'iframe';
      try {
        frameHost = new URL(frameUrl).hostname;
      } catch {
        // ignore
      }
      options?.onStatus?.(`iframe taranıyor: ${frameHost}`);
      const frameHtml = await fetchHtmlForSniffer(frameUrl, {
        referer: options?.referer?.trim() || trimmed,
        userAgent: options?.userAgent,
        useNativeFetch: options?.useNativeFetch,
        signal,
        onStatus: options?.onStatus,
      });
      if (!frameHtml) continue;

      addItems(extractMediaUrlsFromText(frameHtml, frameUrl), frameUrl, frameHost);

      // Level 2 nested player iframe
      const level2Frames = extractIframeUrls(frameHtml, frameUrl).filter((u) => !visited.has(u)).slice(0, 3);
      for (const nestedUrl of level2Frames) {
        if (signal?.aborted) break;
        visited.add(nestedUrl);
        let nestedHost = 'embed';
        try {
          nestedHost = new URL(nestedUrl).hostname;
        } catch {
          // ignore
        }
        options?.onStatus?.(`Derin embed taranıyor: ${nestedHost}`);
        const nestedHtml = await fetchHtmlForSniffer(nestedUrl, {
          referer: frameUrl,
          userAgent: options?.userAgent,
          useNativeFetch: options?.useNativeFetch,
          signal,
          onStatus: options?.onStatus,
        });
        if (!nestedHtml) continue;
        addItems(extractMediaUrlsFromText(nestedHtml, nestedUrl), nestedUrl, nestedHost);
      }
    }
  }

  const order: Record<SniffedMediaItem['kind'], number> = {stream: 0, video: 1, audio: 2, image: 3};
  return Array.from(collected.values()).sort((a, b) => order[a.kind] - order[b.kind]);
}

async function probeDirectContentLength(
  url: string,
  headers: Record<string, string>,
  opts?: {useNativeFetch?: boolean; signal?: AbortSignal}
): Promise<number> {
  const parseRangeOrLength = (hdrs?: Record<string, string> | Headers | null): number => {
    if (!hdrs) return 0;
    const getH = (k: string): string => {
      if (typeof (hdrs as Headers).get === 'function') {
        return (hdrs as Headers).get(k) || '';
      }
      const rec = hdrs as Record<string, string>;
      return rec[k] || rec[k.toLowerCase()] || rec[k.toUpperCase()] || '';
    };
    const contentRange = getH('Content-Range') || getH('content-range');
    const crMatch = contentRange.match(/\/(\d+)\s*$/);
    if (crMatch) {
      const total = Number(crMatch[1]);
      if (Number.isFinite(total) && total > 0) return total;
    }
    const lenStr = getH('Content-Length') || getH('content-length');
    const len = lenStr ? Number(lenStr) : 0;
    return Number.isFinite(len) && len > 0 ? len : 0;
  };

  if (isNativeApp() && opts?.useNativeFetch !== false) {
    try {
      const headRes = await CapacitorHttp.request({
        method: 'HEAD',
        url,
        headers,
        connectTimeout: 7000,
        readTimeout: 7000,
      });
      if (headRes.status >= 200 && headRes.status < 400) {
        const len = parseRangeOrLength(headRes.headers);
        if (len > 0) return len;
      }
    } catch {
      // Fall through to ranged GET
    }
    try {
      const rangeRes = await CapacitorHttp.request({
        method: 'GET',
        url,
        headers: {...headers, Range: 'bytes=0-0'},
        connectTimeout: 7000,
        readTimeout: 7000,
      });
      return parseRangeOrLength(rangeRes.headers);
    } catch {
      return 0;
    }
  }

  try {
    const res = await fetch(url, {method: 'HEAD', signal: opts?.signal});
    const len = parseRangeOrLength(res.headers);
    if (len > 0) return len;
  } catch {
    // Fall through to ranged GET
  }
  try {
    const res = await fetch(url, {method: 'GET', headers: {Range: 'bytes=0-0'}, signal: opts?.signal});
    return parseRangeOrLength(res.headers);
  } catch {
    return 0;
  }
}

/** Probe actual byte size (Content-Length/Range) for direct media or duration/resolution/estimated size for HLS (.m3u8). */
export async function probeSniffedStreamInfo(
  item: SniffedMediaItem,
  opts?: {userAgent?: string; useNativeFetch?: boolean; signal?: AbortSignal}
): Promise<Partial<SniffedMediaItem>> {
  const headers: Record<string, string> = {
    'User-Agent': opts?.userAgent?.trim() || BROWSER_USER_AGENT,
  };
  if (item.referer?.trim()) headers['Referer'] = item.referer.trim();

  try {
    if (item.ext === 'M3U8' || /\.m3u8(?:\?|$)/i.test(item.url)) {
      const manifest = await fetchHtmlForSniffer(item.url, {
        referer: item.referer,
        userAgent: opts?.userAgent,
        useNativeFetch: opts?.useNativeFetch,
        signal: opts?.signal,
      });
      if (!manifest) return {};

      let resolution: string | undefined;
      const resMatches = Array.from(manifest.matchAll(/RESOLUTION=\d+x(\d+)/gi)).map((m) => Number(m[1]));
      if (resMatches.length > 0) {
        resolution = `${Math.max(...resMatches)}p`;
      }

      let mediaPlaylist = manifest;
      let mediaUrl = item.url;
      let bestBandwidth = 0;

      // If master playlist, pick highest-bandwidth variant to probe duration & estimated size
      if (/#EXT-X-STREAM-INF/i.test(manifest)) {
        const lines = manifest.split(/\r?\n/);
        let bestVariantRel = '';
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
          const bwMatch = line.match(/(?:AVERAGE-)?BANDWIDTH=(\d+)/i);
          const bw = bwMatch ? Number(bwMatch[1]) : 0;
          const nextLine = (lines[i + 1] || '').trim();
          if (nextLine && !nextLine.startsWith('#') && bw >= bestBandwidth) {
            bestBandwidth = bw;
            bestVariantRel = nextLine;
          }
        }
        if (bestVariantRel) {
          try {
            mediaUrl = new URL(bestVariantRel, item.url).toString();
            const subManifest = await fetchHtmlForSniffer(mediaUrl, {
              referer: item.referer,
              userAgent: opts?.userAgent,
              useNativeFetch: opts?.useNativeFetch,
              signal: opts?.signal,
            });
            if (subManifest) mediaPlaylist = subManifest;
          } catch {
            // ignore bad variant URL
          }
        }
      }

      let durationSec = 0;
      let segmentCount = 0;
      let firstSegmentRel = '';
      for (const rawLine of mediaPlaylist.split(/\r?\n/)) {
        const line = rawLine.trim();
        const extinf = line.match(/^#EXTINF:([\d.]+)/i);
        if (extinf) {
          durationSec += Number(extinf[1]) || 0;
          segmentCount += 1;
          continue;
        }
        if (!firstSegmentRel && line && !line.startsWith('#')) {
          firstSegmentRel = line;
        }
      }

      let sizeBytes: number | undefined;
      if (bestBandwidth > 0 && durationSec > 0) {
        sizeBytes = Math.round((bestBandwidth * durationSec) / 8);
      } else if (firstSegmentRel && segmentCount > 0) {
        try {
          const segUrl = new URL(firstSegmentRel, mediaUrl).toString();
          const segBytes = await probeDirectContentLength(segUrl, headers, opts);
          if (segBytes > 0) {
            sizeBytes = segBytes * segmentCount;
          }
        } catch {
          // ignore
        }
      }

      return {
        resolution,
        durationSec: durationSec > 0 ? Math.round(durationSec) : undefined,
        sizeBytes: sizeBytes && sizeBytes > 0 ? sizeBytes : undefined,
      };
    }

    const len = await probeDirectContentLength(item.url, headers, opts);
    return len > 0 ? {sizeBytes: len} : {};
  } catch {
    return {};
  }
}

export function loadDownloadHistory(): DownloadHistoryEntry[] {
  try {
    const raw = localStorage.getItem(DL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
  } catch {
    return [];
  }
}

export function saveDownloadHistoryEntry(entry: Omit<DownloadHistoryEntry, 'id' | 'createdAt'>): DownloadHistoryEntry[] {
  const current = loadDownloadHistory().filter((e) => e.url !== entry.url);
  const next: DownloadHistoryEntry[] = [
    {
      ...entry,
      id: `dlh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
    },
    ...current,
  ].slice(0, 40);
  try {
    localStorage.setItem(DL_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore quota error
  }
  return next;
}

export function clearDownloadHistory(): void {
  try {
    localStorage.removeItem(DL_HISTORY_KEY);
  } catch {
    // ignore
  }
}

export function loadDownloadQueue(): DownloadQueueItem[] {
  try {
    const raw = localStorage.getItem(DL_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDownloadQueue(items: DownloadQueueItem[]): void {
  try {
    localStorage.setItem(DL_QUEUE_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    // ignore
  }
}

export function loadSavedCookieProfile(): string {
  try {
    return localStorage.getItem(DL_COOKIE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveCookieProfile(val: string): void {
  try {
    if (val.trim()) localStorage.setItem(DL_COOKIE_KEY, val.trim());
    else localStorage.removeItem(DL_COOKIE_KEY);
  } catch {
    // ignore
  }
}
