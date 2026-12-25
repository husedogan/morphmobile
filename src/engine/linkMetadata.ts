import {CapacitorHttp} from '@capacitor/core';
import type {DownloadEngineId} from '../data/models';
import {BROWSER_USER_AGENT, extractMetaTag} from './mediaUrlResolver';
import {
  MorphEnginesNative,
  NativeProbedAudioFormat,
  NativeProbedVideoFormat,
} from './morphEnginesBridge';
import {isNativeApp} from './nativeBridge';
import {getOwnApiHeaders} from './serverApi';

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
  videoFormats?: NativeProbedVideoFormat[];
  audioFormats?: NativeProbedAudioFormat[];
  metaUnavailable?: boolean;
}

export interface SponsorBlockSegment {
  category: string;
  startSec: number;
  endSec: number;
}

export interface SniffedStreamVariant {
  label: string;
  url: string;
  audioUrl?: string;
  bandwidth?: number;
  resolution?: string;
}

export interface SniffedMediaItem {
  url: string;
  kind: 'video' | 'audio' | 'stream' | 'image' | 'file';
  ext: string;
  label: string;
  pageTitle?: string;
  referer?: string;
  origin?: string;
  cookie?: string;
  userAgent?: string;
  mimeType?: string;
  isHls?: boolean;
  isMasterHls?: boolean;
  audioUrl?: string;
  pairedAudioUrl?: string;
  frameUrl?: string;
  sourceFrame?: string;
  sizeBytes?: number;
  durationSec?: number;
  resolution?: string;
  variants?: SniffedStreamVariant[];
  isHtmlJunk?: boolean;
}

export interface SniffMediaOptions {
  followIframes?: boolean;
  useNativeFetch?: boolean;
  grabAllFiles?: boolean;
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
  status?: 'downloading' | 'completed' | 'failed' | 'cancelled';
  errorMsg?: string;
}

export interface DownloadQueueItem {
  id: string;
  url: string;
  title?: string;
  format: 'video' | 'audio' | 'thumbnail' | 'file';
  quality: string;
  selected: boolean;
  status: 'pending' | 'downloading' | 'done' | 'error';
  error?: string;
  referer?: string;
  origin?: string;
  cookie?: string;
  userAgent?: string;
  isHls?: boolean;
  audioUrl?: string;
  pairedAudioUrl?: string;
  mirrorUrls?: string[];
}

export const DL_HISTORY_KEY = 'morph_dl_history_v1';
export const DL_QUEUE_KEY = 'morph_dl_queue_v1';
export const DL_COOKIE_KEY = 'morph_dl_cookies_v1';

const GENERIC_MEDIA_LABEL_RE =
  /^(?:play|index|master|playlist|video|stream|chunklist|manifest|videoplayback|media|audio|main|\d{1,4})(?:\.(?:m3u8|mpd|mp4|ts|m4s|m4a|aac|mp3|txt))?$/i;

export function isGenericMediaLabel(raw?: string | null): boolean {
  const s = (raw || '').trim();
  if (!s || s.length <= 2) return true;
  if (GENERIC_MEDIA_LABEL_RE.test(s)) return true;
  if (/^\d+\s*\([^)]+\)$/.test(s)) return true;
  return false;
}

export function cleanMediaPageTitle(raw?: string | null): string {
  let s = (raw || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  s = s
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
  s = s.replace(/\s+(?:-|\||—|::)\s+[^-|—]{2,48}$/u, '').trim();
  s = s
    .replace(
      /\s*(?:\|\s*)?(?:full\s*hd|1080p|720p|4k|ücretsiz|bedava|türkçe\s*(?:dublaj|altyaz[ıi]))?\s*(?:izle|watch(?:\s+online)?)\s*$/iu,
      ''
    )
    .trim();
  s = s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > 96) s = s.slice(0, 96).trim();
  if (/^(?:just a moment|attention required|yükleniyor|loading|about:blank|cloudflare)$/i.test(s)) {
    return '';
  }
  return s;
}

export function resolveSniffedMediaTitle(item: {
  pageTitle?: string;
  label?: string;
  referer?: string;
  frameUrl?: string;
  url?: string;
}): string {
  const cleanedPage = cleanMediaPageTitle(item.pageTitle);
  if (cleanedPage && !isGenericMediaLabel(cleanedPage)) return cleanedPage;
  const cleanedLabel = cleanMediaPageTitle(item.label);
  if (cleanedLabel && !isGenericMediaLabel(cleanedLabel)) return cleanedLabel;
  return '';
}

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
    if (host.includes('dailymotion.com') || host === 'dai.ly') return {platform: 'Dailymotion'};
    if (host === 'bsky.app') return {platform: 'Bluesky'};
    if (host.includes('spotify.com')) return {platform: 'Spotify'};
    if (host.includes('pinterest.') || host === 'pin.it') return {platform: 'Pinterest'};
    if (host.includes('pixeldrain.')) return {platform: 'Pixeldrain'};
    if (host === 'gofile.io') return {platform: 'Gofile'};
    if (host.includes('mediafire.com') || host === 'mfi.re') return {platform: 'MediaFire'};
    if (host.startsWith('disk.yandex.') || host === 'yadi.sk') return {platform: 'Yandex Disk'};
    if (host.includes('buzzheavier.com') || host === 'bzzhr.co') return {platform: 'Buzzheavier'};
    if (host === 'drive.google.com') return {platform: 'Google Drive'};
    if (host.includes('dropbox.com')) return {platform: 'Dropbox'};
    if (host.includes('krakenfiles.com')) return {platform: 'Krakenfiles'};
    if (host.includes('1fichier.com')) return {platform: '1fichier'};
    if (host.includes('qiwi.gg')) return {platform: 'Qiwi.gg'};
    if (host.includes('workupload.com')) return {platform: 'Workupload'};
    if (host === 'mega.nz' || host === 'mega.co.nz') return {platform: 'MEGA'};
    if (host.includes('rapidgator.net') || host === 'rg.to') return {platform: 'Rapidgator'};
    if (host.includes('turbobit.net')) return {platform: 'Turbobit'};
    if (host.includes('nitroflare.com')) return {platform: 'Nitroflare'};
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

export type LinkKind =
  | 'POST'
  | 'SHORTS'
  | 'VIDEO'
  | 'PLAYLIST'
  | 'DIRECT_FILE'
  | 'SOCIAL'
  | 'AUDIO'
  | 'WEB';

export type DownloadFormatOption = 'video' | 'audio' | 'thumbnail' | 'file';

export interface SmartLinkAnalysis {
  valid: boolean;
  normalizedUrl: string;
  platformId: SmartPlatformId;
  platformName: string;
  linkKind?: LinkKind;
  contentKind: SmartContentKind;
  contentTypeTr: string;
  contentTypeEn: string;
  accentHex: string;
  suggestedFormat: DownloadFormatOption;
  allowedFormats?: DownloadFormatOption[];
  badgeText?: string;
  videoId?: string;
  host: string;
  hintTr?: string;
  hintEn?: string;
  verifiedMedia?: boolean;
  fixedSourceQuality?: boolean;
}

export function resolveLinkKind(rawUrl: string): LinkKind {
  const analysis = analyzeSmartLink(rawUrl);
  if (!analysis) return 'WEB';
  if (analysis.linkKind) return analysis.linkKind;
  if (
    analysis.platformId === 'direct_video' ||
    analysis.platformId === 'direct_audio' ||
    analysis.platformId === 'direct_image' ||
    analysis.platformId === 'direct_file'
  ) {
    return 'DIRECT_FILE';
  }
  if (analysis.contentKind === 'playlist') return 'PLAYLIST';
  if (analysis.contentKind === 'short') return 'SHORTS';
  if (analysis.contentKind === 'post') return 'POST';
  if (analysis.contentKind === 'audio') return 'AUDIO';
  if (analysis.contentKind === 'video' || analysis.contentKind === 'live') return 'VIDEO';
  return 'WEB';
}

export interface LinkInputValidationResult {
  valid: boolean;
  reason: 'empty' | 'multi_url' | 'unsupported_scheme' | 'malformed' | 'ok';
  urls?: string[];
  normalizedUrl?: string;
}

export function validateLinkInput(rawInput: string): LinkInputValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) return {valid: false, reason: 'empty'};

  const extractedUrls = extractAllUrlsFromPastedText(trimmed);
  if (extractedUrls.length >= 2) {
    return {valid: false, reason: 'multi_url', urls: extractedUrls};
  }

  const candidate = extractedUrls.length === 1 ? extractedUrls[0] : trimmed;

  const schemeMatch = candidate.match(/^([a-z][a-z0-9+.-]*):/i);
  if (schemeMatch && !/^(https?)$/i.test(schemeMatch[1])) {
    return {valid: false, reason: 'unsupported_scheme'};
  }

  const analysis = analyzeSmartLink(candidate);
  if (!analysis) {
    return {valid: false, reason: 'malformed'};
  }
  return {valid: true, reason: 'ok', normalizedUrl: analysis.normalizedUrl};
}

export function analyzeSmartLink(rawInput: string): SmartLinkAnalysis | null {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length < 4) return null;
  if (/\s/.test(trimmed)) return null;

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed)
      ? `https://${trimmed}`
      : '';
  if (!candidate) return null;

  let u: URL;
  try {
    u = new URL(candidate);
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname.includes('.')) return null;
  } catch {
    return null;
  }

  const host = u.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./, '');
  const path = u.pathname.toLowerCase();
  // Preserve signed/expiring query tokens verbatim instead of letting URL.toString() re-encode parameters
  const normalizedUrl = candidate;

  // 1. YouTube & YouTube Music (checked BEFORE direct-file extensions so recognized platforms never hit direct-file)
  if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com') {
    const isMusic = host === 'music.youtube.com';
    const isPost = path.includes('/post/') || path.includes('/community');
    if (isPost) {
      return {
        valid: true,
        normalizedUrl,
        platformId: 'youtube',
        platformName: 'YouTube',
        linkKind: 'POST',
        contentKind: 'post',
        contentTypeTr: 'Gönderi',
        contentTypeEn: 'Post',
        accentHex: '#FF0033',
        suggestedFormat: 'thumbnail',
        allowedFormats: ['thumbnail'],
        badgeText: 'POST',
        host,
        verifiedMedia: true,
        fixedSourceQuality: true,
        hintTr: 'Bu bağlantı bir gönderi; yalnızca kapak görseli indirilebilir.',
        hintEn: 'This link is a post; only the cover image can be downloaded.',
      };
    }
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
        linkKind: u.searchParams.has('list') && !videoId ? 'PLAYLIST' : 'AUDIO',
        contentKind: 'audio',
        contentTypeTr: u.searchParams.has('list') && !videoId ? 'Müzik Listesi' : 'Müzik Parçası',
        contentTypeEn: u.searchParams.has('list') && !videoId ? 'Music Playlist' : 'Music Track',
        accentHex: '#FF0033',
        suggestedFormat: 'audio',
        allowedFormats: ['audio', 'video', 'thumbnail'],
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
        linkKind: 'SHORTS',
        contentKind: 'short',
        contentTypeTr: 'Shorts Videosu',
        contentTypeEn: 'YouTube Shorts',
        accentHex: '#FF0033',
        suggestedFormat: 'video',
        allowedFormats: ['video', 'audio', 'thumbnail'],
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
        linkKind: 'VIDEO',
        contentKind: 'live',
        contentTypeTr: 'Canlı Yayın / Kayıt',
        contentTypeEn: 'Live Stream / VOD',
        accentHex: '#FF0033',
        suggestedFormat: 'video',
        allowedFormats: ['video', 'audio', 'thumbnail'],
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
        linkKind: 'PLAYLIST',
        contentKind: 'playlist',
        contentTypeTr: 'Oynatma Listesi',
        contentTypeEn: 'Playlist',
        accentHex: '#FF0033',
        suggestedFormat: 'video',
        allowedFormats: ['video', 'audio', 'thumbnail'],
        badgeText: 'LIST',
        videoId,
        host,
        verifiedMedia: true,
        hintTr: 'Oynatma listeleri yalnızca Android yt-dlp motorunda tam indirilir; tekil video bağlantısı daha kararlıdır.',
        hintEn: 'Full playlists require the Android yt-dlp engine; single video links work across all modes.',
      };
    }
    return {
      valid: true,
      normalizedUrl,
      platformId: 'youtube',
      platformName: 'YouTube',
      linkKind: 'VIDEO',
      contentKind: 'video',
      contentTypeTr: 'Video',
      contentTypeEn: 'Video',
      accentHex: '#FF0033',
      suggestedFormat: 'video',
      allowedFormats: ['video', 'audio', 'thumbnail'],
      badgeText: 'HD',
      videoId,
      host,
      verifiedMedia: true,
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
        linkKind: 'SOCIAL',
        contentKind: 'short',
        contentTypeTr: 'Reels Videosu',
        contentTypeEn: 'Instagram Reels',
        accentHex: '#E1306C',
        suggestedFormat: 'video',
        allowedFormats: ['video', 'audio', 'thumbnail'],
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
        linkKind: 'SOCIAL',
        contentKind: 'story',
        contentTypeTr: 'Hikaye (Story)',
        contentTypeEn: 'Story',
        accentHex: '#E1306C',
        suggestedFormat: 'video',
        allowedFormats: ['video', 'audio', 'thumbnail'],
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
        linkKind: 'SOCIAL',
        contentKind: 'video',
        contentTypeTr: 'IGTV Videosu',
        contentTypeEn: 'IGTV Video',
        accentHex: '#E1306C',
        suggestedFormat: 'video',
        allowedFormats: ['video', 'audio', 'thumbnail'],
        badgeText: 'IGTV',
        host,
      };
    }
    return {
      valid: true,
      normalizedUrl,
      platformId: 'instagram',
      platformName: 'Instagram',
      linkKind: 'SOCIAL',
      contentKind: 'post',
      contentTypeTr: path.includes('/p/') || path.includes('/share/') ? 'Gönderi (Video / Fotoğraf)' : 'Instagram İçeriği',
      contentTypeEn: path.includes('/p/') || path.includes('/share/') ? 'Post (Video / Photo)' : 'Instagram Content',
      accentHex: '#E1306C',
      suggestedFormat: 'video',
      allowedFormats: ['video', 'audio', 'thumbnail'],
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
      linkKind: 'SOCIAL',
      contentKind: isPhoto ? 'image' : 'short',
      contentTypeTr: isPhoto ? 'Fotoğraf Slaytı' : 'Kısa Video (Filigransız)',
      contentTypeEn: isPhoto ? 'Photo Slideshow' : 'Short Video (No Watermark)',
      accentHex: '#25F4EE',
      suggestedFormat: isPhoto ? 'thumbnail' : 'video',
      allowedFormats: ['video', 'audio', 'thumbnail'],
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
      linkKind: 'SOCIAL',
      contentKind: isSpace ? 'audio' : 'post',
      contentTypeTr: isSpace ? 'Sesli Alan (Space)' : 'Gönderi / Video',
      contentTypeEn: isSpace ? 'Audio Space' : 'Post / Video',
      accentHex: '#94A3B8',
      suggestedFormat: isSpace ? 'audio' : 'video',
      allowedFormats: ['video', 'audio', 'thumbnail'],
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
      verifiedMedia: false,
      hintTr: 'Spotify ses akışları DRM korumalıdır; indirme yalnızca desteklenen bir yedek motor/çözücü yanıt verirse çalışır.',
      hintEn: 'Spotify audio is DRM-protected; download works only if a configured backup resolver supports the track.',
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
      linkKind: 'SOCIAL',
      contentKind: host === 'v.redd.it' ? 'video' : 'post',
      contentTypeTr: host === 'v.redd.it' ? 'Reddit Videosu' : 'Gönderi / Medya',
      contentTypeEn: host === 'v.redd.it' ? 'Reddit Video' : 'Post / Media',
      accentHex: '#FF4500',
      suggestedFormat: 'video',
      allowedFormats: ['video', 'audio', 'thumbnail'],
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
    const isLive = !isClip && !path.includes('/videos/');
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
      verifiedMedia: isClip,
      hintTr: isLive
        ? 'Canlı Twitch yayınları için Android yt-dlp veya Akış Avcısı gerekebilir.'
        : undefined,
      hintEn: isLive
        ? 'Live Twitch streams may require Android yt-dlp or Stream Sniffer.'
        : undefined,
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
      verifiedMedia: true,
    };
  }

  // 13b. Bluesky
  if (host === 'bsky.app') {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'web',
      platformName: 'Bluesky',
      contentKind: 'video',
      contentTypeTr: 'Bluesky Gönderisi',
      contentTypeEn: 'Bluesky Post',
      accentHex: '#0085FF',
      suggestedFormat: 'video',
      badgeText: 'BSKY',
      host,
      verifiedMedia: true,
    };
  }

  // 14. Cloud storage & file hosters
  if (
    host === 'drive.google.com' ||
    host === 'drive.usercontent.google.com' ||
    host === 'dropbox.com' ||
    host.endsWith('.dropbox.com') ||
    host === 'pixeldrain.com' ||
    host === 'pixeldrain.dev' ||
    host === 'gofile.io' ||
    host === 'mediafire.com' ||
    host.endsWith('.mediafire.com') ||
    host === 'mfi.re' ||
    host === 'yadi.sk' ||
    host.startsWith('disk.yandex.') ||
    host === 'buzzheavier.com' ||
    host.endsWith('.buzzheavier.com') ||
    host === 'bzzhr.co' ||
    host === 'krakenfiles.com' ||
    host.endsWith('.krakenfiles.com') ||
    host === '1fichier.com' ||
    host.endsWith('.1fichier.com') ||
    host === 'qiwi.gg' ||
    host.endsWith('.qiwi.gg') ||
    host === 'workupload.com' ||
    host.endsWith('.workupload.com') ||
    host === 'mega.nz' ||
    host === 'mega.co.nz' ||
    host === 'rapidgator.net' ||
    host.endsWith('.rapidgator.net') ||
    host === 'rg.to' ||
    host === 'turbobit.net' ||
    host.endsWith('.turbobit.net') ||
    host === 'nitroflare.com' ||
    host.endsWith('.nitroflare.com')
  ) {
    const cloudName = host.includes('google')
      ? 'Google Drive'
      : host.includes('dropbox')
        ? 'Dropbox'
        : host.includes('pixeldrain')
          ? 'Pixeldrain'
          : host === 'gofile.io'
            ? 'Gofile'
            : host.includes('mediafire') || host === 'mfi.re'
              ? 'MediaFire'
              : host.includes('yandex') || host === 'yadi.sk'
                ? 'Yandex Disk'
                : host.includes('buzzheavier') || host === 'bzzhr.co'
                  ? 'Buzzheavier'
                  : host.includes('krakenfiles')
                    ? 'Krakenfiles'
                    : host.includes('1fichier')
                      ? '1fichier'
                      : host.includes('qiwi.gg')
                        ? 'Qiwi.gg'
                        : host.includes('workupload')
                          ? 'Workupload'
                          : host === 'mega.nz' || host === 'mega.co.nz'
                            ? 'MEGA'
                            : host.includes('rapidgator') || host === 'rg.to'
                              ? 'Rapidgator'
                              : host.includes('turbobit')
                                ? 'Turbobit'
                                : 'Nitroflare';
    const isMega = cloudName === 'MEGA';
    const needsDebrid = cloudName === 'Rapidgator' || cloudName === 'Turbobit' || cloudName === 'Nitroflare';
    return {
      valid: true,
      normalizedUrl,
      platformId: 'cloud',
      platformName: cloudName,
      contentKind: 'file',
      contentTypeTr: 'Bulut / Barındırıcı Dosyası',
      contentTypeEn: 'Cloud / Hoster File',
      accentHex: '#38BDF8',
      suggestedFormat: 'file',
      badgeText: 'CLOUD',
      host,
      verifiedMedia: !isMega && !needsDebrid,
      fixedSourceQuality: true,
      hintTr: isMega
        ? 'MEGA bağlantıları istemci şifre çözme gerektirdiğinden her ortamda çözümlenemeyebilir.'
        : needsDebrid
          ? `${cloudName} bağlantıları için Ayarlar bölümünde Debrid API anahtarı veya Akış Avcısı gerekebilir.`
          : undefined,
      hintEn: isMega
        ? 'MEGA links use client-side encryption and may not resolve directly on all platforms.'
        : needsDebrid
          ? `${cloudName} links may require a Debrid API key in Settings or Stream Sniffer.`
          : undefined,
    };
  }

  // 14.5 Direct media / file extensions (only when URL is NOT a recognized social/video/cloud platform — Y2)
  const extMatch = path.match(/\.([a-z0-9]{2,5})$/i);
  const ext = extMatch?.[1]?.toLowerCase() || '';
  if (['mp4', 'webm', 'mov', 'mkv', 'm4v', 'avi', 'm3u8', 'mpd'].includes(ext)) {
    const isAdaptive = ext === 'm3u8' || ext === 'mpd';
    return {
      valid: true,
      normalizedUrl,
      platformId: 'direct_video',
      platformName: host,
      linkKind: 'DIRECT_FILE',
      contentKind: 'video',
      contentTypeTr: isAdaptive ? 'Canlı / HLS Akışı' : `Doğrudan Video (${ext.toUpperCase()})`,
      contentTypeEn: isAdaptive ? 'HLS / DASH Stream' : `Direct Video (${ext.toUpperCase()})`,
      accentHex: '#38BDF8',
      suggestedFormat: 'video',
      badgeText: ext.toUpperCase(),
      host,
      verifiedMedia: true,
      fixedSourceQuality: !isAdaptive,
    };
  }
  if (['mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac', 'opus'].includes(ext)) {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'direct_audio',
      platformName: host,
      linkKind: 'DIRECT_FILE',
      contentKind: 'audio',
      contentTypeTr: `Doğrudan Ses (${ext.toUpperCase()})`,
      contentTypeEn: `Direct Audio (${ext.toUpperCase()})`,
      accentHex: '#34D399',
      suggestedFormat: 'audio',
      badgeText: ext.toUpperCase(),
      host,
      verifiedMedia: true,
      fixedSourceQuality: true,
    };
  }
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'svg'].includes(ext)) {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'direct_image',
      platformName: host,
      linkKind: 'DIRECT_FILE',
      contentKind: 'image',
      contentTypeTr: `Doğrudan Görsel (${ext.toUpperCase()})`,
      contentTypeEn: `Direct Image (${ext.toUpperCase()})`,
      accentHex: '#F472B6',
      suggestedFormat: 'thumbnail',
      badgeText: ext.toUpperCase(),
      host,
      verifiedMedia: true,
      fixedSourceQuality: true,
    };
  }
  if (
    [
      'pdf',
      'zip',
      'rar',
      '7z',
      'tar',
      'gz',
      'bz2',
      'xz',
      'docx',
      'xlsx',
      'pptx',
      'txt',
      'csv',
      'json',
      'epub',
      'apk',
      'exe',
      'msi',
      'dmg',
      'iso',
    ].includes(ext)
  ) {
    return {
      valid: true,
      normalizedUrl,
      platformId: 'direct_file',
      platformName: host,
      linkKind: 'DIRECT_FILE',
      contentKind: 'file',
      contentTypeTr: `Doğrudan Dosya (${ext.toUpperCase()})`,
      contentTypeEn: `Direct File (${ext.toUpperCase()})`,
      accentHex: '#A78BFA',
      suggestedFormat: 'file',
      badgeText: ext.toUpperCase(),
      host,
      verifiedMedia: true,
      fixedSourceQuality: true,
    };
  }

  // 15. Generic web link — domain/URL parsed cleanly, but playable/direct media NOT yet verified
  return {
    valid: true,
    normalizedUrl,
    platformId: 'web',
    platformName: host,
    linkKind: 'WEB',
    contentKind: 'video',
    contentTypeTr: 'Web Sayfası (Doğrulanmadı)',
    contentTypeEn: 'Webpage (Unverified)',
    accentHex: '#818CF8',
    suggestedFormat: 'video',
    host,
    verifiedMedia: false,
    hintTr: 'Bağlantı biçimi geçerli ancak doğrudan medya akışı doğrulanmadı. Sayfa içinde video varsa Akış Avcısı sekmesi önerilir.',
    hintEn: 'URL format is valid, but direct media is not verified yet. Use Stream Sniffer if the page embeds a player.',
  };
}

const SUPPORTED_PLATFORM_NAMES = new Set<string>([
  'YouTube',
  'YouTube Music',
  'Instagram',
  'TikTok',
  'X / Twitter',
  'Vimeo',
  'SoundCloud',
  'Reddit',
  'Facebook',
  'Twitch',
  'Dailymotion',
  'Bluesky',
  'Spotify',
  'Pinterest',
  'Pixeldrain',
  'Gofile',
  'MediaFire',
  'Yandex Disk',
  'Buzzheavier',
  'Google Drive',
  'Dropbox',
  'Krakenfiles',
  '1fichier',
  'Qiwi.gg',
  'Workupload',
  'MEGA',
  'Rapidgator',
  'Turbobit',
  'Nitroflare',
]);

export function isSupportedMediaUrl(text: string): boolean {
  const trimmed = text.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return false;
  const {platform} = detectPlatformFromUrl(trimmed);
  if (SUPPORTED_PLATFORM_NAMES.has(platform)) return true;
  return /\.(mp4|webm|m3u8|mpd|mp3|m4a|aac|wav|flac|ogg|opus|mov|mkv|m4v)(\?|$)/i.test(trimmed);
}

export function estimateSizeByQuality(quality: string, durationSec = 240): number {
  const sec = Math.max(15, durationSec);
  const kbpsMap: Record<string, number> = {
    best: 9500,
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

  // Direct file probe (browser HEAD -> CapacitorHttp on APK -> /api/probe-media on Web server)
  if (/\.(mp4|webm|mov|mkv|mp3|m4a|wav|ogg|flac|m3u8|pdf|zip|rar|7z|apk|jpg|jpeg|png|webp)(\?|$)/i.test(url)) {
    const fileName = decodeURIComponent(url.split('?')[0].split('/').pop() || 'media');
    let directBytes: number | undefined;
    let directMime: string | undefined;

    if (isNativeApp()) {
      try {
        const len = await probeDirectContentLength(url, {'User-Agent': BROWSER_USER_AGENT}, {useNativeFetch: true, signal});
        if (len > 0) directBytes = len;
      } catch {
        // Ignore probe failure
      }
    } else {
      try {
        const head = await fetch(url, {method: 'HEAD', signal});
        if (head.ok) {
          const len = Number(head.headers.get('content-length') || '0');
          if (len > 0) directBytes = len;
          directMime = head.headers.get('content-type') || undefined;
        }
      } catch {
        // CORS may block HEAD on Web; try server /api/probe-media safely if available
      }
      if (!directBytes) {
        try {
          const probeRes = await fetch('/api/probe-media', {
            method: 'POST',
            headers: getOwnApiHeaders({'Content-Type': 'application/json'}),
            body: JSON.stringify({url}),
            signal,
          });
          if (probeRes.ok && (probeRes.headers.get('content-type') || '').includes('application/json')) {
            const p = (await probeRes.json()) as {ok?: boolean; isHtml?: boolean; sizeBytes?: number; contentType?: string};
            if (p?.ok && !p.isHtml) {
              if (p.sizeBytes && p.sizeBytes > 0) directBytes = p.sizeBytes;
              if (p.contentType) directMime = p.contentType;
            }
          }
        } catch {
          // Static PWA / offline — ignore gracefully
        }
      }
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

  const analysis = analyzeSmartLink(url);
  const isPostLink = analysis?.linkKind === 'POST';

  // YouTube Community / Post links: fetch og:title & og:image directly (skip NewPipe/noembed which fail on posts)
  if (isPostLink) {
    try {
      let html = '';
      if (isNativeApp()) {
        const res = await CapacitorHttp.get({
          url,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8',
          },
          connectTimeout: 10_000,
          readTimeout: 12_000,
          responseType: 'text',
        });
        if (res.status >= 200 && res.status < 400 && typeof res.data === 'string') {
          html = res.data;
        }
      } else {
        const res = await fetch(url, {signal});
        if (res.ok) {
          html = await res.text();
        }
      }
      if (html) {
        const rawOgTitle =
          extractMetaTag(html, ['og:title', 'twitter:title']) ||
          html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() ||
          '';
        const rawOgDesc = extractMetaTag(html, ['og:description', 'twitter:description']) || '';
        const rawOgImage = extractMetaTag(html, ['og:image', 'twitter:image']) || undefined;
        const cleanTitle = rawOgTitle
          .replace(/\s*-\s*YouTube\s*$/i, '')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&amp;/g, '&')
          .trim();
        const bestTitle = cleanTitle || rawOgDesc.trim().slice(0, 110);
        if (bestTitle || rawOgImage) {
          return {
            url,
            title: bestTitle,
            author: cleanTitle && rawOgDesc && bestTitle !== cleanTitle ? cleanTitle : platform,
            platform,
            thumbnailUrl: rawOgImage,
            metaUnavailable: !bestTitle && !rawOgImage,
          };
        }
      }
    } catch {
      // Fall through to honest unavailable state
    }
    return {
      url,
      title: '',
      author: '',
      platform,
      metaUnavailable: true,
    };
  }

  const supportsNewPipeProbe =
    !isPostLink &&
    /(youtube\.com|youtu\.be|music\.youtube\.com|soundcloud\.com|bandcamp\.com|media\.ccc\.de)/i.test(url);

  const oembedTargetUrl =
    videoId && (platform === 'YouTube' || platform === 'YouTube Music')
      ? `https://www.youtube.com/watch?v=${videoId}`
      : url;

  const probeNewPipeSafe = async () => {
    if (!isNativeApp() || !supportsNewPipeProbe || signal?.aborted) return null;
    try {
      const probePromise = MorphEnginesNative.probeNewPipeFormats({url: oembedTargetUrl});
      const timeoutPromise = new Promise<null>((resolve) => {
        const t = setTimeout(() => resolve(null), 9500);
        signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(t);
            resolve(null);
          },
          {once: true}
        );
      });
      const res = await Promise.race([probePromise, timeoutPromise]);
      if (!res || signal?.aborted) return null;
      return res;
    } catch {
      return null;
    }
  };

  const extractDurationFromYtHtml = (html: string): number => {
    const lenMatch = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
    if (lenMatch?.[1]) {
      const n = Number(lenMatch[1]);
      if (Number.isFinite(n) && n > 0) return n;
    }
    const approxMatch = html.match(/"approxDurationMs"\s*:\s*"(\d+)"/);
    if (approxMatch?.[1]) {
      const n = Math.round(Number(approxMatch[1]) / 1000);
      if (Number.isFinite(n) && n > 0) return n;
    }
    const isoMatch = html.match(/itemprop=["']duration["'][^>]+content=["'](PT[^"']+)["']/i);
    if (isoMatch?.[1]) {
      const m = isoMatch[1].match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
      if (m) {
        const total = Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
        if (total > 0) return total;
      }
    }
    return 0;
  };

  const parseColonDurationText = (text: string): number => {
    const clean = text.trim();
    if (!/^\d{1,2}(?::\d{1,2}){1,2}$/.test(clean)) return 0;
    const parts = clean.split(':').map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  };

  const findSearchDurationSec = (node: unknown, targetId: string, depth = 0): number => {
    if (!node || typeof node !== 'object' || depth > 14) return 0;
    if (Array.isArray(node)) {
      for (const item of node) {
        const sec = findSearchDurationSec(item, targetId, depth + 1);
        if (sec > 0) return sec;
      }
      return 0;
    }
    const obj = node as Record<string, unknown>;
    if (obj.videoId === targetId) {
      const lenObj = obj.lengthText as {simpleText?: string} | undefined;
      if (lenObj?.simpleText) {
        const s = parseColonDurationText(lenObj.simpleText);
        if (s > 0) return s;
      }
      if (Array.isArray(obj.thumbnailOverlays)) {
        for (const ov of obj.thumbnailOverlays) {
          const tr = (ov as Record<string, unknown>)?.thumbnailOverlayTimeStatusRenderer as
            | {text?: {simpleText?: string}}
            | undefined;
          if (tr?.text?.simpleText) {
            const s = parseColonDurationText(tr.text.simpleText);
            if (s > 0) return s;
          }
        }
      }
    }
    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') {
        const sec = findSearchDurationSec(val, targetId, depth + 1);
        if (sec > 0) return sec;
      }
    }
    return 0;
  };

  const fetchYouTubeDurationFallback = async (): Promise<number | undefined> => {
    if (!videoId || (platform !== 'YouTube' && platform !== 'YouTube Music') || signal?.aborted) {
      return undefined;
    }
    try {
      if (isNativeApp()) {
        // 1) Fast InnerTube ANDROID_VR 1.60.19 player probe (~30KB JSON)
        try {
          const vrUa =
            'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';
          const pRes = await CapacitorHttp.post({
            url: 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': vrUa,
              'X-YouTube-Client-Name': '28',
              'X-YouTube-Client-Version': '1.60.19',
            },
            data: {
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
            },
            connectTimeout: 6_000,
            readTimeout: 6_000,
            responseType: 'json',
          });
          if (pRes.status >= 200 && pRes.status < 300 && pRes.data && !signal?.aborted) {
            const pj = typeof pRes.data === 'string' ? JSON.parse(pRes.data) : pRes.data;
            const sec =
              Number(pj?.videoDetails?.lengthSeconds) ||
              Number(pj?.microformat?.playerMicroformatRenderer?.lengthSeconds) ||
              0;
            if (Number.isFinite(sec) && sec > 0) return sec;
          }
        } catch {
          // Proceed to InnerTube search fallback
        }

        // 2) InnerTube search fallback (bypasses playability bot wall)
        try {
          const sRes = await CapacitorHttp.post({
            url: 'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
            data: {
              query: videoId,
              context: {
                client: {
                  clientName: 'WEB',
                  clientVersion: '2.20250301.00.00',
                  hl: 'en',
                  gl: 'US',
                },
              },
            },
            connectTimeout: 6_000,
            readTimeout: 6_000,
            responseType: 'json',
          });
          if (sRes.status >= 200 && sRes.status < 300 && sRes.data && !signal?.aborted) {
            const sj = typeof sRes.data === 'string' ? JSON.parse(sRes.data) : sRes.data;
            const sec = findSearchDurationSec(sj, videoId);
            if (sec > 0) return sec;
          }
        } catch {
          // Proceed to watch HTML fallback
        }

        // 3) Watch HTML fallback with SOCS consent cookie
        const res = await CapacitorHttp.get({
          url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'en-US,en;q=0.9',
            Cookie: 'SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg',
          },
          connectTimeout: 7_000,
          readTimeout: 8_000,
          responseType: 'text',
        });
        if (res.status >= 200 && res.status < 400 && typeof res.data === 'string' && !signal?.aborted) {
          const sec = extractDurationFromYtHtml(res.data);
          if (sec > 0) return sec;
        }
      } else {
        const res = await fetch('/api/yt-meta', {
          method: 'POST',
          headers: getOwnApiHeaders({'Content-Type': 'application/json'}),
          body: JSON.stringify({videoId}),
          signal,
        });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const data = (await res.json()) as {ok?: boolean; durationSec?: number};
          if (typeof data.durationSec === 'number' && data.durationSec > 0) {
            return data.durationSec;
          }
        }
      }
    } catch {
      // Ignore fallback failure
    }
    return undefined;
  };

  // Run oEmbed/noembed, native NewPipe format probe, and YouTube duration fallback in parallel
  const nativeProbeTask = probeNewPipeSafe();
  const ytDurationFallbackTask = fetchYouTubeDurationFallback();

  let baseMeta: LinkMediaMeta | null = null;
  // 1) Try official YouTube oEmbed first for YouTube/Shorts (handles /shorts/ reliably via watch?v= normalization)
  if (videoId && (platform === 'YouTube' || platform === 'YouTube Music')) {
    try {
      const ytOembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(oembedTargetUrl)}&format=json`;
      let data: {title?: string; author_name?: string; thumbnail_url?: string; provider_name?: string} | null = null;
      if (isNativeApp()) {
        const res = await CapacitorHttp.get({
          url: ytOembedUrl,
          headers: {Accept: 'application/json', 'User-Agent': BROWSER_USER_AGENT},
          connectTimeout: 8_000,
          readTimeout: 8_000,
          responseType: 'json',
        });
        if (res.status >= 200 && res.status < 300 && res.data) {
          data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
        }
      } else {
        const res = await fetch(ytOembedUrl, {signal});
        if (res.ok) data = (await res.json()) as typeof data;
      }
      if (data && (data.title || data.thumbnail_url)) {
        baseMeta = {
          url,
          title: data.title?.trim() || '',
          author: data.author_name?.trim() || platform,
          platform: data.provider_name || platform,
          thumbnailUrl:
            data.thumbnail_url ||
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          videoId,
        };
      }
    } catch {
      // Fallback to noembed below
    }
  }

  // 1b) Direct official oEmbed / public API metadata for Dailymotion, SoundCloud, Vimeo & Bluesky
  if (!baseMeta && (platform === 'Dailymotion' || platform === 'SoundCloud' || platform === 'Vimeo')) {
    const directOembed =
      platform === 'Dailymotion'
        ? `https://www.dailymotion.com/services/oembed?url=${encodeURIComponent(url)}&format=json`
        : platform === 'SoundCloud'
          ? `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(url)}`
          : `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`;
    try {
      let data: {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
        provider_name?: string;
        duration?: number;
      } | null = null;
      if (isNativeApp()) {
        const res = await CapacitorHttp.get({
          url: directOembed,
          headers: {Accept: 'application/json', 'User-Agent': BROWSER_USER_AGENT},
          connectTimeout: 7_000,
          readTimeout: 7_000,
          responseType: 'json',
        });
        if (res.status >= 200 && res.status < 300 && res.data) {
          data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
        }
      } else {
        const res = await fetch(directOembed, {signal});
        if (res.ok) data = (await res.json()) as typeof data;
      }
      if (data && (data.title || data.thumbnail_url)) {
        baseMeta = {
          url,
          title: data.title?.trim() || '',
          author: data.author_name?.trim() || platform,
          platform: data.provider_name || platform,
          thumbnailUrl: data.thumbnail_url || undefined,
          durationSec: typeof data.duration === 'number' && data.duration > 0 ? data.duration : undefined,
        };
      }
    } catch {
      // Fall through to noembed below
    }
  }

  if (!baseMeta && platform === 'Bluesky') {
    try {
      const bm = new URL(url).pathname.match(/^\/profile\/([^/]+)\/post\/([^/?#]+)/i);
      if (bm?.[1] && bm?.[2]) {
        const apiUrl = `https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(
          `at://${bm[1]}/app.bsky.feed.post/${bm[2]}`
        )}&depth=0`;
        const res = await fetch(apiUrl, {signal});
        if (res.ok) {
          const j = (await res.json()) as {
            thread?: {
              post?: {
                author?: {displayName?: string; handle?: string};
                record?: {text?: string};
                embed?: {
                  thumbnail?: string;
                  images?: Array<{thumb?: string; fullsize?: string}>;
                  media?: {thumbnail?: string; images?: Array<{thumb?: string; fullsize?: string}>};
                };
              };
            };
          };
          const post = j.thread?.post;
          const embed = post?.embed?.media || post?.embed;
          const title = (post?.record?.text || '').replace(/\s+/g, ' ').trim().slice(0, 110);
          const thumb = embed?.thumbnail || embed?.images?.[0]?.thumb || embed?.images?.[0]?.fullsize;
          if (title || thumb) {
            baseMeta = {
              url,
              title: title || `Bluesky @${bm[1]}`,
              author: post?.author?.displayName || post?.author?.handle || bm[1],
              platform: 'Bluesky',
              thumbnailUrl: thumb,
            };
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  // 2) Try noembed (CORS-friendly aggregator for YouTube, Vimeo, SoundCloud, TikTok, Reddit, Flickr)
  if (!baseMeta) {
    try {
      const res = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(oembedTargetUrl)}`, {signal});
      if (res.ok) {
        const data = (await res.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
          provider_name?: string;
          error?: string;
        };
        if (!data.error && (data.title || data.thumbnail_url)) {
          baseMeta = {
            url,
            title: data.title?.trim() || '',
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
  }

  const [nativeProbe, fallbackYtDuration] = await Promise.all([nativeProbeTask, ytDurationFallbackTask]);
  if (nativeProbe) {
    const durationSec =
      typeof nativeProbe.durationSec === 'number' && nativeProbe.durationSec > 0
        ? nativeProbe.durationSec
        : fallbackYtDuration && fallbackYtDuration > 0
          ? fallbackYtDuration
          : baseMeta?.durationSec;
    const videoFormats = Array.isArray(nativeProbe.videoFormats) ? nativeProbe.videoFormats : undefined;
    const audioFormats = Array.isArray(nativeProbe.audioFormats) ? nativeProbe.audioFormats : undefined;
    const resolvedTitle = nativeProbe.title?.trim() || baseMeta?.title || '';
    return {
      url,
      title: resolvedTitle,
      author: nativeProbe.uploader?.trim() || baseMeta?.author || platform,
      platform: baseMeta?.platform || platform,
      thumbnailUrl:
        nativeProbe.thumbnailUrl ||
        baseMeta?.thumbnailUrl ||
        (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined),
      durationSec,
      videoId,
      videoFormats: videoFormats && videoFormats.length > 0 ? videoFormats : undefined,
      audioFormats: audioFormats && audioFormats.length > 0 ? audioFormats : undefined,
      metaUnavailable: !resolvedTitle,
    };
  }

  if (baseMeta) {
    return fallbackYtDuration && !baseMeta.durationSec
      ? {...baseMeta, durationSec: fallbackYtDuration}
      : baseMeta;
  }

  if (videoId) {
    return {
      url,
      title: '',
      author: 'YouTube',
      platform,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      durationSec: fallbackYtDuration,
      videoId,
      metaUnavailable: true,
    };
  }

  return {
    url,
    title: '',
    author: '',
    platform,
    metaUnavailable: true,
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

const UI_IMAGE_NOISE_RE =
  /(?:favicon|apple-touch-icon|logo|sprite|avatar|emoji|icon[-_.]|badge|placeholder|blank\.|spacer|pixel\.|1x1|gravatar|banner-ad)/i;

const FILE_GRAB_EXTS = new Set([
  'pdf',
  'zip',
  'rar',
  '7z',
  'tar',
  'gz',
  'bz2',
  'xz',
  'apk',
  'docx',
  'xlsx',
  'pptx',
  'epub',
  'iso',
  'exe',
  'msi',
  'dmg',
  'csv',
  'txt',
]);

export function extractAllUrlsFromPastedText(rawText: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const normalized = rawText.replace(/\\u0026/gi, '&').replace(/&amp;/gi, '&');
  const re = /https?:\/\/[^\s"'<>`[\]{}|\\^]+/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized)) !== null) {
    let candidate = m[0].trim();
    candidate = candidate.replace(/[.,;!?:'"]+$/, '');
    while (candidate.endsWith(')') && (candidate.match(/\(/g)?.length ?? 0) < (candidate.match(/\)/g)?.length ?? 0)) {
      candidate = candidate.slice(0, -1);
    }
    try {
      const parsed = new URL(candidate);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.')) {
        const canon = parsed.toString();
        if (!seen.has(canon)) {
          seen.add(canon);
          out.push(canon);
        }
      }
    } catch {
      // ignore malformed match
    }
  }
  return out;
}

export function extractMediaUrlsFromText(
  rawText: string,
  baseUrl?: string,
  grabAllFiles = false
): SniffedMediaItem[] {
  const found = new Map<string, SniffedMediaItem>();
  // Decode escaped HTML/JS URL separators and HTML quote entities before scanning
  const normalizedText = rawText
    .replace(/&amp;/gi, '&')
    .replace(/&quot;|&#0*34;/gi, '"')
    .replace(/&apos;|&#0*39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u002F/gi, '/')
    .replace(/\\\//g, '/');

  const addCandidate = (raw: string, forceKind?: SniffedMediaItem['kind'], forceExt?: string) => {
    let resolved = raw.trim().replace(/[),.;'"]+$/, '');
    if (!resolved || resolved.startsWith('data:') || resolved.startsWith('blob:') || resolved.startsWith('javascript:')) {
      return;
    }
    try {
      if (resolved.startsWith('//')) resolved = `https:${resolved}`;
      else if (resolved.startsWith('/') && baseUrl) resolved = new URL(resolved, baseUrl).href;
      if (!/^https?:\/\//i.test(resolved)) return;
      const cleanPath = resolved.split('?')[0].toLowerCase();
      // Skip HLS/DASH segment files and scripts/styles
      if (/\.(?:ts|m4s|key|vtt|srt|js|css|svg|ico|woff2?)$/i.test(cleanPath)) return;

      const pathExt = cleanPath.includes('.') ? cleanPath.split('.').pop() || '' : '';
      let ext = forceExt || pathExt || 'mp4';
      let kind: SniffedMediaItem['kind'] = forceKind || 'video';
      const isHlsUrl =
        ext === 'm3u8' ||
        /\.m3u8(?:[?#&]|$)|\/hls2?\/|master\.txt|chunklist|playlist\.m3u/i.test(resolved);

      if (isHlsUrl) {
        kind = 'stream';
        ext = 'm3u8';
      } else if (ext === 'mpd' || /\.mpd(?:[?#&]|$)/i.test(resolved)) {
        kind = 'stream';
        ext = 'mpd';
      } else if (['mp3', 'm4a', 'ogg', 'wav', 'flac', 'aac', 'opus'].includes(ext)) {
        kind = 'audio';
      } else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
        if (UI_IMAGE_NOISE_RE.test(resolved)) return;
        kind = 'image';
      } else if (forceKind === 'file' || FILE_GRAB_EXTS.has(ext)) {
        kind = 'file';
        if (!forceExt && !FILE_GRAB_EXTS.has(ext)) ext = 'FILE';
      }
      const filePart = decodeURIComponent(resolved.split('?')[0].split('/').pop() || resolved);
      if (!found.has(resolved)) {
        found.set(resolved, {
          url: resolved,
          kind,
          ext: ext.toUpperCase(),
          isHls: kind === 'stream' && ext.toLowerCase() === 'm3u8',
          label: filePart.slice(0, 64) || `${ext.toUpperCase()} Stream`,
        });
      }
    } catch {
      // ignore invalid URL fragment
    }
  };

  // 0. Safely unpack Dean Edwards packed JS blocks (eval(function(p,a,c,k,e,d)...)) WITHOUT eval/Function
  const unpackedChunks: string[] = [];
  const packerRe =
    /\}\(\s*(['"])((?:\\.|(?!\1)[^\\]){20,120000})\1\s*,\s*(\d{1,2})\s*,\s*(\d{1,5})\s*,\s*(['"])((?:\\.|(?!\5)[^\\])+?)\5\.split\(\s*['"]\|['"]\s*\)/g;
  let pkMatch: RegExpExecArray | null;
  while ((pkMatch = packerRe.exec(normalizedText)) !== null) {
    try {
      const payload = pkMatch[2]
        .replace(/\\'/g, "'")
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
      const radix = Math.max(2, Math.min(62, Number(pkMatch[3]) || 36));
      const count = Math.min(8000, Number(pkMatch[4]) || 0);
      const symtab = pkMatch[6].split('|');
      const encodeBase = (n: number): string => {
        const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
        if (n < radix) return chars[n] || '';
        return encodeBase(Math.floor(n / radix)) + (chars[n % radix] || '');
      };
      let unpacked = payload;
      const dict = new Map<string, string>();
      for (let idx = 0; idx < count && idx < symtab.length; idx++) {
        const word = symtab[idx];
        if (word) dict.set(encodeBase(idx), word);
      }
      if (dict.size > 0) {
        unpacked = unpacked.replace(/\b[0-9a-zA-Z]+\b/g, (tok) => dict.get(tok) || tok);
        unpackedChunks.push(unpacked);
      }
    } catch {
      // ignore malformed packer block
    }
  }

  // 0b. Safely decode Base64-encoded https:// URLs ("aHR0cHM6Ly...")
  const b64Decoded: string[] = [];
  const b64UrlRe = /aHR0cHM6Ly[A-Za-z0-9+/_=-]{12,420}/g;
  let b64m: RegExpExecArray | null;
  while ((b64m = b64UrlRe.exec(normalizedText)) !== null) {
    try {
      const std = b64m[0].replace(/-/g, '+').replace(/_/g, '/');
      const padded = std + '='.repeat((4 - (std.length % 4)) % 4);
      const dec = atob(padded);
      if (/^https?:\/\/[^\s"'<>]{10,}$/i.test(dec)) {
        b64Decoded.push(dec);
      }
    } catch {
      // ignore invalid base64
    }
  }

  const scanCorpus = [normalizedText, ...unpackedChunks, ...b64Decoded].join('\n');

  // 1. Standard media URLs with known extensions
  const pattern =
    /(?:https?:\/\/|\/\/|\/)[^\s"'<>`()\\]+?\.(?:m3u8|mpd|mp4|webm|mov|mkv|mp3|m4a|ogg|wav|flac|aac|opus|webp|jpg|jpeg|png)(?:\?[^\s"'<>`()\\]*)?/gi;
  const matches = scanCorpus.match(pattern) ?? [];
  for (const raw of matches) {
    addCandidate(raw);
  }

  // 2. Player JSON/JS config keys (JWPlayer, Video.js, Plyr, Artplayer, HLS.js) including extensionless HLS/MP4 URLs
  const playerKeyRe =
    /(?:["']?(?:file|source|hls|hlsUrl|streamUrl|videoUrl|playbackUrl|manifestUrl|m3u8|mp4)["']?\s*[:=]\s*["'])(https?:\/\/[^"'\\s<>]{12,})["']/gi;
  let pm: RegExpExecArray | null;
  while ((pm = playerKeyRe.exec(scanCorpus)) !== null) {
    const candidate = pm[1];
    if (/\.m3u8|\/hls|playlist|master|manifest/i.test(candidate)) {
      addCandidate(candidate, 'stream', 'm3u8');
    } else if (/\.mp4|\.webm|\.mov|videoplayback|mime=video/i.test(candidate)) {
      addCandidate(candidate, 'video', 'mp4');
    } else if (/\.mp3|\.m4a|\.ogg|mime=audio/i.test(candidate)) {
      addCandidate(candidate, 'audio', 'm4a');
    }
  }

  // 3. <video> / <audio> / <source> tags
  const mediaTagRe = /<(?:video|audio|source)\b[^>]*\bsrc=["']([^"']+)["']/gi;
  while ((pm = mediaTagRe.exec(scanCorpus)) !== null) {
    const candidate = pm[1];
    if (candidate) {
      addCandidate(candidate, /\.m3u8/i.test(candidate) ? 'stream' : 'video');
    }
  }

  // 4. All-File Link Grabber (<a href>, archives, documents, installers, cloud file hosts)
  if (grabAllFiles) {
    const fileUrlPattern =
      /(?:https?:\/\/|\/\/|\/)[^\s"'<>`()\\]+?\.(?:pdf|zip|rar|7z|tar|gz|bz2|xz|apk|docx|xlsx|pptx|epub|iso|exe|msi|dmg|csv|txt)(?:\?[^\s"'<>`()\\]*)?/gi;
    const fileMatches = scanCorpus.match(fileUrlPattern) ?? [];
    for (const raw of fileMatches) {
      addCandidate(raw, 'file');
    }

    const anchorHrefRe = /<a\b[^>]*\bhref=["']([^"']+)["']/gi;
    let am: RegExpExecArray | null;
    while ((am = anchorHrefRe.exec(scanCorpus)) !== null) {
      const href = am[1];
      if (!href) continue;
      if (
        /\.(?:mp4|webm|mov|mkv|mp3|m4a|ogg|wav|flac|aac|opus|m3u8|mpd|pdf|zip|rar|7z|tar|gz|bz2|xz|apk|docx|xlsx|pptx|epub|iso|exe|msi|dmg|csv|txt)(?:[?#]|$)/i.test(
          href
        )
      ) {
        addCandidate(href);
      } else if (
        /(?:drive\.google\.com\/file\/|dropbox\.com\/s|pixeldrain\.com\/u\/|gofile\.io\/d\/|mediafire\.com\/file\/|disk\.yandex\.|yadi\.sk\/|buzzheavier\.com\/[a-z0-9])/i.test(
          href
        )
      ) {
        addCandidate(href, 'file', 'CLOUD');
      }
    }

    const cloudHostUrlRe =
      /https?:\/\/(?:drive\.google\.com\/file\/d\/[^\s"'<>]+|dropbox\.com\/s\/[^\s"'<>]+|pixeldrain\.com\/u\/[A-Za-z0-9_-]+|gofile\.io\/d\/[A-Za-z0-9_-]+|(?:www\.)?mediafire\.com\/file\/[^\s"'<>]+|disk\.yandex\.[a-z.]+\/[^\s"'<>]+|yadi\.sk\/d\/[^\s"'<>]+|buzzheavier\.com\/[A-Za-z0-9_-]+)/gi;
    const cloudMatches = scanCorpus.match(cloudHostUrlRe) ?? [];
    for (const cu of cloudMatches) {
      addCandidate(cu, 'file', 'CLOUD');
    }
  }

  // Sort streams/videos/audio/files before images (cap images at 8 and files at 40)
  const order: Record<SniffedMediaItem['kind'], number> = {stream: 0, video: 1, audio: 2, file: 3, image: 4};
  const all = Array.from(found.values()).sort((a, b) => order[a.kind] - order[b.kind]);
  let imgCount = 0;
  let fileCount = 0;
  return all.filter((item) => {
    if (item.kind === 'image') {
      imgCount += 1;
      return imgCount <= 8;
    }
    if (item.kind === 'file') {
      fileCount += 1;
      return fileCount <= 40;
    }
    return true;
  });
}

/** Parse a pasted browser DevTools "Copy as cURL" command into a ready-to-download SniffedMediaItem with all headers. */
export function parseCurlSniffInput(rawText: string): SniffedMediaItem | null {
  const trimmed = rawText.trim();
  if (!/^curl\s+/i.test(trimmed)) return null;
  const decodeAnsiC = (s: string) =>
    s
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\'/g, "'")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  const cleaned = trimmed.replace(/\\\r?\n/g, ' ').replace(/\^\r?\n/g, ' ');
  const urlMatch =
    cleaned.match(/curl\s+(?:-[a-zA-Z]+\s+(?:\$?'[^']*'|"[^"]*"|\S+)\s+)*\$?['"]?(https?:\/\/[^'"\s]+)['"]?/i) ||
    cleaned.match(/\$?['"](https?:\/\/[^'"\s]+)['"]/i) ||
    cleaned.match(/(https?:\/\/[^\s'"]+)/i);
  const url = urlMatch?.[1]?.trim();
  if (!url || !/^https?:\/\//i.test(url)) return null;

  let referer = '';
  let origin = '';
  let cookie = '';
  let userAgent = '';

  const headerRe = /(?:-H|--header)\s+\$?(['"])((?:\\.|(?!\1)[^\\])*)\1/gi;
  let hm: RegExpExecArray | null;
  while ((hm = headerRe.exec(cleaned)) !== null) {
    const line = decodeAnsiC(hm[2]);
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (key === 'referer') referer = val;
    else if (key === 'origin') origin = val;
    else if (key === 'cookie') cookie = val;
    else if (key === 'user-agent') userAgent = val;
  }
  const cookieFlag = cleaned.match(/(?:-b|--cookie)\s+\$?(['"])((?:\\.|(?!\1)[^\\])*)\1/i);
  if (!cookie && cookieFlag?.[2]) cookie = decodeAnsiC(cookieFlag[2]).trim();
  const uaFlag = cleaned.match(/(?:-A|--user-agent)\s+\$?(['"])((?:\\.|(?!\1)[^\\])*)\1/i);
  if (!userAgent && uaFlag?.[2]) userAgent = decodeAnsiC(uaFlag[2]).trim();

  const lower = url.split('?')[0].toLowerCase();
  const isHls = /\.m3u8(?:[?#&]|$)|\/hls2?\/|master\.txt|chunklist|playlist/i.test(url);
  const isAudio = /\.(?:mp3|m4a|ogg|aac|flac|wav)$/i.test(lower);
  const ext = isHls
    ? 'M3U8'
    : isAudio
      ? (lower.split('.').pop() || 'MP3').toUpperCase()
      : /\.(?:mp4|webm|mov|mkv)$/i.test(lower)
        ? (lower.split('.').pop() || 'MP4').toUpperCase()
        : 'MP4';
  const filePart = decodeURIComponent(url.split('?')[0].split('/').pop() || 'cURL Stream');

  return {
    url,
    kind: isHls ? 'stream' : isAudio ? 'audio' : 'video',
    ext,
    isHls,
    label: filePart.slice(0, 64) || `${ext} Stream`,
    referer: referer || undefined,
    origin: origin || undefined,
    cookie: cookie || undefined,
    userAgent: userAgent || undefined,
    sourceFrame: 'cURL',
  };
}

const IFRAME_SKIP_RE =
  /(?:googlesyndication|doubleclick|google-analytics|googletagmanager|facebook\.com\/plugins|platform\.twitter|disqus\.com|recaptcha|hcaptcha|turnstile|challenges\.cloudflare|cloudflareinsights\.com|beacon\.min\.js|mc\.yandex|clarity\.ms|hotjar|sentry\.io|onesignal|criteo|taboola|outbrain|mgid|scorecardresearch|ads\.|adservice\.|\.(?:js|css|png|jpg|jpeg|webp|gif|svg|woff2?)(?:[?#]|$))/i;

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

function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal, fallbackValue?: T): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return fallbackValue !== undefined
      ? Promise.resolve(fallbackValue)
      : Promise.reject(new Error('Aborted'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      if (fallbackValue !== undefined) resolve(fallbackValue);
      else reject(new Error('Aborted'));
    };
    signal.addEventListener('abort', onAbort, {once: true});
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function createTimedAbortSignal(parent?: AbortSignal, timeoutMs = 8000): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const ctrl = new AbortController();
  const onParentAbort = () => ctrl.abort();
  if (parent) {
    if (parent.aborted) ctrl.abort();
    else parent.addEventListener('abort', onParentAbort, {once: true});
  }
  const timer = globalThis.setTimeout(() => ctrl.abort(), timeoutMs);
  return {
    signal: ctrl.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      parent?.removeEventListener('abort', onParentAbort);
    },
  };
}

async function fetchHtmlForSniffer(
  targetUrl: string,
  opts: {referer?: string; userAgent?: string; useNativeFetch?: boolean; signal?: AbortSignal; onStatus?: (msg: string) => void}
): Promise<string> {
  if (opts.signal?.aborted) return '';
  if (IFRAME_SKIP_RE.test(targetUrl)) return '';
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
      try {
        const headRes = await raceWithAbort(
          CapacitorHttp.request({
            method: 'HEAD',
            url: targetUrl,
            headers,
            connectTimeout: 4_500,
            readTimeout: 4_500,
          }),
          opts.signal
        );
        if (headRes.status >= 200 && headRes.status < 400) {
          const ctEntry = Object.entries(headRes.headers || {}).find(
            ([k]) => k.toLowerCase() === 'content-type'
          )?.[1];
          const clEntry = Object.entries(headRes.headers || {}).find(
            ([k]) => k.toLowerCase() === 'content-length'
          )?.[1];
          const ctStr = String(Array.isArray(ctEntry) ? ctEntry[0] : ctEntry || '').toLowerCase();
          const clNum = Number(Array.isArray(clEntry) ? clEntry[0] : clEntry || '0');
          if (
            /^(?:video|audio|image)\/|application\/(?:octet-stream|javascript|x-javascript|zip|x-rar|x-7z|pdf|vnd\.android\.package-archive|x-tar|gzip)|text\/(?:css|javascript)/i.test(
              ctStr
            ) ||
            (Number.isFinite(clNum) && clNum > 4 * 1024 * 1024)
          ) {
            return '';
          }
        }
      } catch {
        if (opts.signal?.aborted) return '';
      }
      if (opts.signal?.aborted) return '';
      const res = await raceWithAbort(
        CapacitorHttp.get({
          url: targetUrl,
          headers,
          connectTimeout: 7_500,
          readTimeout: 7_500,
          responseType: 'text',
        }),
        opts.signal
      );
      const text = typeof res.data === 'string' ? res.data : '';
      if (isCf(res.status, text)) {
        opts.onStatus?.('Cloudflare doğrulaması algılandı — "Tarayıcıda Aç & Yakala" ile canlı açın.');
        return '';
      }
      if (res.status >= 200 && res.status < 400 && text.length > 40) {
        return text;
      }
    } catch {
      if (opts.signal?.aborted) return '';
    }
  }

  const candidates = [
    targetUrl,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`,
  ];

  for (const endpoint of candidates) {
    if (opts.signal?.aborted) break;
    const timed = createTimedAbortSignal(opts.signal, 7_500);
    try {
      const res = await fetch(endpoint, {
        signal: timed.signal,
        headers: endpoint === targetUrl && opts.referer?.trim() ? {Referer: opts.referer.trim()} : undefined,
      });
      const text = await res.text().catch(() => '');
      if (isCf(res.status, text)) {
        opts.onStatus?.('Cloudflare doğrulaması algılandı — "Tarayıcıda Aç & Yakala" ile canlı açın.');
        return '';
      }
      if (res.ok && text && text.length > 40) {
        return text;
      }
    } catch {
      // try next CORS fallback
    } finally {
      timed.cleanup();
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

  // 0. If user pasted a browser DevTools "Copy as cURL" command, extract stream + full headers immediately
  const curlParsed = parseCurlSniffInput(trimmed);
  if (curlParsed) {
    return [
      {
        ...curlParsed,
        referer: options?.referer?.trim() || curlParsed.referer,
        userAgent: options?.userAgent?.trim() || curlParsed.userAgent,
      },
    ];
  }

  const grabAll = options?.grabAllFiles === true;

  // If user pasted HTML or multiple lines, parse directly first
  if (!/^https?:\/\/\S+$/i.test(trimmed)) {
    const directItems = extractMediaUrlsFromText(trimmed, undefined, grabAll);
    if (options?.referer?.trim()) {
      return directItems.map((i) => ({...i, referer: options.referer?.trim()}));
    }
    return directItems;
  }

  // If it's already a direct media link, return it right away
  const direct = extractMediaUrlsFromText(trimmed, undefined, grabAll);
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
  const sortOrder: Record<SniffedMediaItem['kind'], number> = {stream: 0, video: 1, audio: 2, file: 3, image: 4};

  // Web/PWA: prefer our own SSRF-safe Express /api/sniff-page endpoint (2-level iframes, zero CORS issues)
  if (!isNativeApp()) {
    try {
      const apiRes = await fetch('/api/sniff-page', {
        method: 'POST',
        headers: getOwnApiHeaders({'Content-Type': 'application/json'}),
        body: JSON.stringify({
          url: trimmed,
          referer: options?.referer?.trim() || undefined,
          userAgent: options?.userAgent?.trim() || undefined,
          followIframes,
        }),
        signal,
      });
      if (apiRes.ok) {
        const data = (await apiRes.json()) as {
          ok?: boolean;
          blockedByChallenge?: boolean;
          frames?: Array<{url: string; referer: string; label: string; html: string}>;
        };
        if (data?.ok) {
          if (Array.isArray(data.frames)) {
            for (const fr of data.frames) {
              if (!fr.html) continue;
              addItems(extractMediaUrlsFromText(fr.html, fr.url, grabAll), fr.referer || fr.url, fr.label);
            }
          }
          if (collected.size > 0) {
            return Array.from(collected.values()).sort((a, b) => sortOrder[a.kind] - sortOrder[b.kind]);
          }
          if (data.blockedByChallenge) {
            options?.onStatus?.(
              'Site Cloudflare / bot koruması uyguluyor. "Tarayıcıda Aç & Yakala" penceresinden açın veya tarayıcı Ağ (F12) sekmesinden Copy as cURL yapıştırın.'
            );
            return [];
          }
        }
      }
    } catch {
      // Fall through to client-side fetch/proxies if backend is unavailable
    }
  }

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

  addItems(extractMediaUrlsFromText(rootHtml, trimmed, grabAll), options?.referer?.trim() || trimmed, 'Ana Sayfa');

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

      addItems(extractMediaUrlsFromText(frameHtml, frameUrl, grabAll), frameUrl, frameHost);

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
        addItems(extractMediaUrlsFromText(nestedHtml, nestedUrl, grabAll), nestedUrl, nestedHost);
      }
    }
  }

  return Array.from(collected.values()).sort((a, b) => sortOrder[a.kind] - sortOrder[b.kind]);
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

/** Probe actual byte size (Content-Length/Range) for direct media or duration/resolution/variants for HLS (.m3u8). */
export async function probeSniffedStreamInfo(
  item: SniffedMediaItem,
  opts?: {userAgent?: string; useNativeFetch?: boolean; signal?: AbortSignal}
): Promise<Partial<SniffedMediaItem>> {
  const headers: Record<string, string> = {
    'User-Agent': opts?.userAgent?.trim() || item.userAgent?.trim() || BROWSER_USER_AGENT,
  };
  if (item.referer?.trim()) headers['Referer'] = item.referer.trim();
  if (item.origin?.trim()) headers['Origin'] = item.origin.trim();
  if (item.cookie?.trim()) headers['Cookie'] = item.cookie.trim();

  // Web/PWA: use our own SSRF-safe Express /api/probe-media route (zero CORS issues, parses HLS variants)
  if (!isNativeApp()) {
    try {
      const apiRes = await fetch('/api/probe-media', {
        method: 'POST',
        headers: getOwnApiHeaders({'Content-Type': 'application/json'}),
        body: JSON.stringify({
          url: item.url,
          referer: item.referer,
          origin: item.origin,
          cookie: item.cookie,
          userAgent: opts?.userAgent?.trim() || item.userAgent,
        }),
        signal: opts?.signal,
      });
      if (apiRes.ok) {
        const p = (await apiRes.json()) as {
          ok?: boolean;
          isHtml?: boolean;
          isHls?: boolean;
          sizeBytes?: number;
          contentType?: string;
          durationSec?: number;
          variants?: SniffedStreamVariant[];
        };
        if (p?.ok) {
          if (p.isHtml) {
            return {isHtmlJunk: true};
          }
          const topRes = p.variants?.[0]?.label;
          const topAudioUrl = p.variants?.[0]?.audioUrl;
          return {
            sizeBytes: p.sizeBytes && p.sizeBytes > 0 ? p.sizeBytes : undefined,
            mimeType: p.contentType || undefined,
            isHls: p.isHls ? true : item.isHls,
            isMasterHls: Boolean(p.variants && p.variants.length > 0) || item.isMasterHls,
            audioUrl: topAudioUrl || item.audioUrl,
            ext: p.isHls ? 'M3U8' : item.ext,
            kind: p.isHls ? 'stream' : item.kind,
            durationSec: p.durationSec && p.durationSec > 0 ? p.durationSec : undefined,
            resolution: topRes || item.resolution,
            variants: p.variants && p.variants.length > 0 ? p.variants : undefined,
          };
        }
      }
    } catch {
      // Fall through to direct browser/native probe
    }
  }

  try {
    if (item.isHls || item.ext === 'M3U8' || /\.m3u8(?:\?|$)/i.test(item.url)) {
      const manifest = await fetchHtmlForSniffer(item.url, {
        referer: item.referer,
        userAgent: opts?.userAgent || item.userAgent,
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
      const variants: SniffedStreamVariant[] = [];
      const audioGroups = new Map<string, string>();
      const preferredAudioGroups = new Set<string>();
      let defaultAudioUrl = '';

      // Parse #EXT-X-MEDIA:TYPE=AUDIO first so demuxed HLS variants retain their companion audio playlist
      const lines = manifest.split(/\r?\n/);
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('#EXT-X-MEDIA') || !/TYPE=AUDIO/i.test(line)) continue;
        const uriMatch = line.match(/URI="([^"]+)"/i);
        const grpMatch = line.match(/GROUP-ID="([^"]+)"/i);
        if (!uriMatch?.[1]) continue;
        try {
          const absAudio = new URL(uriMatch[1], item.url).toString();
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
          // ignore invalid audio track uri
        }
      }

      // If master playlist, collect all quality variants & pick highest-bandwidth variant to probe duration
      let isMasterHls = false;
      if (/#EXT-X-STREAM-INF/i.test(manifest)) {
        isMasterHls = true;
        let bestVariantRel = '';
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
          const bwMatch = line.match(/(?:AVERAGE-)?BANDWIDTH=(\d+)/i);
          const rMatch = line.match(/RESOLUTION=(\d+x\d+)/i);
          const audGrpMatch = line.match(/AUDIO="([^"]+)"/i);
          const bw = bwMatch ? Number(bwMatch[1]) : 0;
          let nextLine = '';
          for (let j = i + 1; j < lines.length; j++) {
            const candidate = lines[j].trim();
            if (!candidate) continue;
            if (candidate.startsWith('#EXT-X-STREAM-INF')) break;
            if (!candidate.startsWith('#')) {
              nextLine = candidate;
              break;
            }
          }
          if (nextLine) {
            try {
              const absUrl = new URL(nextLine, item.url).toString();
              if (!variants.some((v) => v.url === absUrl)) {
                const height = rMatch?.[1] ? rMatch[1].split('x')[1] : '';
                const matchedAudio =
                  (audGrpMatch?.[1] ? audioGroups.get(audGrpMatch[1]) : undefined) || defaultAudioUrl || undefined;
                variants.push({
                  label: height ? `${height}p` : bw > 0 ? `${Math.round(bw / 1000)}k` : `Akış ${variants.length + 1}`,
                  url: absUrl,
                  audioUrl: matchedAudio,
                  bandwidth: bw || undefined,
                  resolution: rMatch?.[1],
                });
              }
            } catch {
              // ignore bad variant url
            }
            if (bw >= bestBandwidth) {
              bestBandwidth = bw;
              bestVariantRel = nextLine;
            }
          }
        }
        variants.sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0));
        // Disambiguate colliding resolution labels using bitrate
        const labelFreq = new Map<string, number>();
        for (const v of variants) {
          labelFreq.set(v.label, (labelFreq.get(v.label) || 0) + 1);
        }
        for (const v of variants) {
          if ((labelFreq.get(v.label) || 0) > 1 && v.bandwidth && v.bandwidth > 0) {
            v.label = `${v.label} · ${(v.bandwidth / 1_000_000).toFixed(1)} Mbps`;
          }
        }
        if (bestVariantRel) {
          try {
            mediaUrl = new URL(bestVariantRel, item.url).toString();
            const subManifest = await fetchHtmlForSniffer(mediaUrl, {
              referer: item.referer,
              userAgent: opts?.userAgent || item.userAgent,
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

      const masterAudioUrl = variants[0]?.audioUrl || defaultAudioUrl || item.audioUrl;
      return {
        isHls: true,
        isMasterHls,
        audioUrl: masterAudioUrl,
        resolution,
        durationSec: durationSec > 0 ? Math.round(durationSec) : undefined,
        sizeBytes: sizeBytes && sizeBytes > 0 ? sizeBytes : undefined,
        variants: variants.length > 0 ? variants.slice(0, 8) : undefined,
      };
    }

    const len = await probeDirectContentLength(item.url, headers, opts);
    return len > 0 ? {sizeBytes: len} : {};
  } catch {
    return {};
  }
}

export const DL_HISTORY_UPDATED_EVENT = 'morph:dl-history-updated';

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

export function saveDownloadHistoryEntry(
  entry: Omit<DownloadHistoryEntry, 'id' | 'createdAt'>
): DownloadHistoryEntry[] {
  const cleanUrl = (entry.url || '').trim();
  if (!cleanUrl) return loadDownloadHistory();
  const safeThumb =
    entry.thumbnailUrl && (!entry.thumbnailUrl.startsWith('data:') || entry.thumbnailUrl.length <= 2048)
      ? entry.thumbnailUrl
      : undefined;
  const current = loadDownloadHistory().filter((e) => e.url.trim() !== cleanUrl);
  const next: DownloadHistoryEntry[] = [
    {
      ...entry,
      url: cleanUrl,
      thumbnailUrl: safeThumb,
      status: entry.status ?? 'downloading',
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
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(DL_HISTORY_UPDATED_EVENT));
  }
  return next;
}

export function updateDownloadHistoryStatus(
  url: string,
  status: 'downloading' | 'completed' | 'failed' | 'cancelled',
  opts?: {title?: string; errorMsg?: string}
): DownloadHistoryEntry[] {
  const cleanUrl = url.trim();
  if (!cleanUrl) return loadDownloadHistory();
  const current = loadDownloadHistory();
  const idx = current.findIndex((e) => e.url.trim() === cleanUrl);
  if (idx < 0) return current;
  const updated: DownloadHistoryEntry = {
    ...current[idx],
    status,
    title: opts?.title?.trim() || current[idx].title,
    errorMsg: status === 'completed' || status === 'downloading' ? undefined : opts?.errorMsg?.slice(0, 140),
  };
  const next = [...current];
  next[idx] = updated;
  try {
    localStorage.setItem(DL_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore quota error
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(DL_HISTORY_UPDATED_EVENT));
  }
  return next;
}

export function reconcileInterruptedDownloads(lang: 'tr' | 'en' = 'tr'): DownloadHistoryEntry[] {
  const current = loadDownloadHistory();
  let changed = false;
  const next = current.map((entry) => {
    if (entry.status === 'downloading') {
      changed = true;
      return {
        ...entry,
        status: 'failed' as const,
        errorMsg: lang === 'tr' ? 'İndirme yarıda kesildi' : 'Download interrupted',
      };
    }
    return entry;
  });
  if (changed) {
    try {
      localStorage.setItem(DL_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(DL_HISTORY_UPDATED_EVENT));
    }
  }
  return next;
}

export function clearDownloadHistory(): void {
  try {
    localStorage.removeItem(DL_HISTORY_KEY);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(DL_HISTORY_UPDATED_EVENT));
  }
}

export function loadDownloadQueue(): DownloadQueueItem[] {
  try {
    const raw = localStorage.getItem(DL_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (q): q is DownloadQueueItem =>
          Boolean(q) &&
          typeof q === 'object' &&
          typeof q.id === 'string' &&
          q.id.trim().length > 0 &&
          typeof q.url === 'string' &&
          q.url.trim().length > 0
      )
      .map((q) => ({
        ...q,
        status: q.status === 'downloading' ? 'pending' : q.status,
        error: q.status === 'downloading' ? undefined : q.error,
      }));
  } catch {
    return [];
  }
}

export function saveDownloadQueue(items: DownloadQueueItem[]): void {
  // K-3: Never write session cookies into plaintext localStorage queue storage.
  const sanitized = items.map(({cookie: _droppedCookie, ...rest}) => rest);
  for (const limit of [500, 300, 150, 100]) {
    try {
      localStorage.setItem(DL_QUEUE_KEY, JSON.stringify(sanitized.slice(-limit)));
      return;
    } catch {
      // Quota exceeded — retry with smaller tail slice
    }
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

export interface VideoQualityChoice {
  id: string;
  label: string;
  shortLabel: string;
  codec: string;
  estimatedBytes?: number;
  height?: number;
}

export interface RecommendDownloadEngineInput {
  url: string;
  smartAnalysis?: ReturnType<typeof analyzeSmartLink> | null;
  isNative: boolean;
  cobaltUrl?: string;
  format: string;
  showSponsorBlock?: boolean;
  sbEnabled?: boolean;
  sbCatsCount?: number;
  showSubtitlesAndCookie?: boolean;
  embedSubtitles?: string;
  cookieText?: string;
  showTrimTool?: boolean;
  trimEnabled?: boolean;
}

export function recommendDownloadEngine(input: RecommendDownloadEngineInput): DownloadEngineId | null {
  const analysis = input.smartAnalysis ?? analyzeSmartLink(input.url);
  if (!analysis || !analysis.valid) return null;
  const pid = analysis.platformId;
  const native = input.isNative;
  const hasCobalt = Boolean((input.cobaltUrl || '').trim());
  const isMediaFormat = input.format !== 'thumbnail' && input.format !== 'file';
  const needsYtDlpPro =
    isMediaFormat &&
    ((Boolean(input.showSponsorBlock) && Boolean(input.sbEnabled) && (input.sbCatsCount ?? 0) > 0) ||
      (Boolean(input.showSubtitlesAndCookie) && Boolean(input.embedSubtitles) && input.embedSubtitles !== 'off') ||
      Boolean((input.cookieText || '').trim()));
  const wantsTrim = Boolean(input.showTrimTool) && Boolean(input.trimEnabled) && isMediaFormat;

  if (native && needsYtDlpPro) {
    return 'ytdlp_native';
  }
  if (wantsTrim) {
    if (!native) return 'builtin';
    if (pid === 'youtube' || pid === 'youtube_music' || pid === 'soundcloud') {
      return 'newpipe';
    }
    return 'ytdlp_native';
  }

  if (
    analysis.linkKind === 'DIRECT_FILE' ||
    pid === 'cloud' ||
    pid === 'direct_audio' ||
    pid === 'direct_file' ||
    pid === 'direct_image' ||
    pid === 'direct_video'
  ) {
    return 'builtin';
  }
  if (pid === 'youtube' || pid === 'youtube_music' || pid === 'soundcloud') {
    if (native) return 'newpipe';
    return hasCobalt ? 'cobalt' : 'builtin';
  }
  if (
    pid === 'tiktok' ||
    pid === 'instagram' ||
    pid === 'twitter' ||
    pid === 'reddit' ||
    pid === 'facebook' ||
    pid === 'pinterest'
  ) {
    if (hasCobalt) return 'cobalt';
    return native ? 'ytdlp_native' : 'builtin';
  }
  if (
    pid === 'twitch' ||
    pid === 'vimeo' ||
    pid === 'dailymotion' ||
    pid === 'spotify' ||
    analysis.linkKind === 'PLAYLIST'
  ) {
    return native ? 'ytdlp_native' : hasCobalt ? 'cobalt' : 'builtin';
  }
  return native ? 'ytdlp_native' : 'builtin';
}

export function buildVideoQualityChoices(
  probed: NativeProbedVideoFormat[] | undefined,
  _url: string,
  lang: 'tr' | 'en' = 'tr'
): VideoQualityChoice[] {
  const isTr = lang === 'tr';
  if (probed && probed.length > 0) {
    const formatCodecTag = (rawCodec: string, container: string) => {
      const c = (rawCodec || '').toLowerCase();
      const cont = (container || 'mp4').toUpperCase();
      if (c.startsWith('avc1') || c.includes('h264')) return `H.264 · ${cont}`;
      if (c.startsWith('hvc1') || c.startsWith('hev1') || c.includes('hevc')) return `HEVC · ${cont}`;
      if (c.startsWith('vp9') || c.startsWith('vp09')) return `VP9 · ${cont}`;
      if (c.startsWith('av01') || c.includes('av1')) return `AV1 · ${cont}`;
      return cont;
    };

    const sorted = probed
      .filter((vf) => typeof vf?.height === 'number' && vf.height > 0)
      .slice()
      .sort((a, b) => {
        if (b.height !== a.height) return b.height - a.height;
        const fpsDiff = (b.fps || 0) - (a.fps || 0);
        if (fpsDiff !== 0) return fpsDiff;
        return (b.bitrate || 0) - (a.bitrate || 0);
      });

    const seenIds = new Set<string>();
    const choices: VideoQualityChoice[] = [];
    for (const vf of sorted) {
      const h = vf.height;
      const is60 = (vf.fps || 0) >= 50;
      const id = vf.id?.trim() || `${h}p${is60 ? '60' : ''}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const prefix = h >= 2160 ? '4K · ' : h >= 1440 ? '2K · ' : '';
      const fpsSuffix = is60 ? ' 60fps' : h === 1080 ? ' HD' : '';
      const shortLabel =
        h >= 2160 ? (is60 ? '4K60' : '4K') : h >= 1440 ? (is60 ? '2K60' : '2K') : id;
      choices.push({
        id,
        label: `${prefix}${h}p${fpsSuffix}`,
        shortLabel,
        codec: formatCodecTag(vf.codec, vf.container),
        estimatedBytes: vf.estimatedBytes > 0 ? vf.estimatedBytes : undefined,
        height: h,
      });
    }
    if (choices.length > 0) return choices;
  }

  // Honest fallback when real source formats are not yet probed:
  // never advertise fake 4K/2K/1080p60 tiers that may not exist on the source video.
  return [
    {
      id: 'best',
      label: isTr ? 'En İyi (Mevcut)' : 'Best (Available)',
      shortLabel: isTr ? 'En İyi' : 'Best',
      codec: 'AUTO',
    },
    {id: '1080p', label: '1080p HD', shortLabel: '1080p', codec: 'MP4', height: 1080},
    {id: '720p', label: '720p', shortLabel: '720p', codec: 'MP4', height: 720},
    {id: '480p', label: '480p', shortLabel: '480p', codec: 'MP4', height: 480},
    {id: '360p', label: '360p', shortLabel: '360p', codec: 'MP4', height: 360},
  ];
}

export function resolveBestFitVideoQuality(
  choices: VideoQualityChoice[],
  requestedQuality: string,
  fallbackDefault = 'best'
): string {
  if (choices.some((q) => q.id === requestedQuality)) {
    return requestedQuality;
  }
  const withHeights = choices
    .filter((q) => typeof q.height === 'number' && q.height > 0)
    .slice()
    .sort((a, b) => (b.height ?? 0) - (a.height ?? 0));

  if (requestedQuality === 'best' && withHeights.length > 0) {
    return withHeights[0].id;
  }
  if (withHeights.length > 0) {
    const requestedMatch = requestedQuality.match(/(\d{3,4})/);
    const requestedH = requestedMatch ? Number(requestedMatch[1]) : 1080;
    const bestFit =
      withHeights.find((q) => (q.height ?? 0) <= requestedH) ??
      withHeights[withHeights.length - 1];
    return bestFit.id;
  }
  return choices[0]?.id ?? fallbackDefault;
}
