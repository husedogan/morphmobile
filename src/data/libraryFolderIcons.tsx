import React from 'react';
import {
  Archive,
  AudioLines,
  BookOpen,
  Bookmark,
  Briefcase,
  Camera,
  Clapperboard,
  Cloud,
  Download,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Film,
  FolderHeart,
  FolderLock,
  FolderOpen,
  Globe,
  Headphones,
  Heart,
  Image as ImageIcon,
  Inbox,
  Layers,
  LayoutGrid,
  Link2,
  Lock,
  Mic,
  Music,
  Package,
  PlayCircle,
  Share2,
  Shield,
  Sparkles,
  Star,
  Tag,
  Video,
} from 'lucide-react';

export type FolderIconComponent = React.FC<{className?: string; style?: React.CSSProperties}>;

export interface FolderIconOption {
  id: string;
  Icon: FolderIconComponent;
}

const makeBrandSvg = (paths: React.ReactNode): FolderIconComponent =>
  ({className, style}) => (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
    >
      {paths}
    </svg>
  );

// Core media & download platform icons
const SocialYouTube = makeBrandSvg(
  <>
    <rect x="2.5" y="5.5" width="19" height="13" rx="3.5" />
    <polygon points="10,9.2 15.5,12 10,14.8" fill="currentColor" stroke="none" />
  </>
);

const SocialInstagram = makeBrandSvg(
  <>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
  </>
);

const SocialTikTok = makeBrandSvg(
  <path d="M14.5 3v11.2a3.8 3.8 0 1 1-3-3.7V7.2a7 7 0 1 0 6.2 7V8.4a6.4 6.4 0 0 0 3.8 1.3V6.5a3.7 3.7 0 0 1-3.8-3.5h-3.2Z" />
);

const SocialX = makeBrandSvg(
  <path d="M4 4l6.8 8.3L4.4 20h2.2l5.2-6.1L16.5 20H20l-7.1-8.7L19 4h-2.2l-4.8 5.6L7.5 4H4Z" />
);

const SocialWhatsApp = makeBrandSvg(
  <>
    <path d="M20.5 11.8a8.5 8.5 0 0 1-12.5 7.5L3.5 20.5l1.3-4.3A8.5 8.5 0 1 1 20.5 11.8Z" />
    <path d="M9.5 9.2c.3-.6.8-.6 1.1-.1l.8 1.3c.2.3.1.8-.2 1l-.5.4c.5 1 1.4 1.8 2.4 2.3l.4-.5c.3-.3.7-.4 1-.2l1.3.8c.4.3.5.8 0 1.2-.7.6-1.8.8-2.8.4-2-.8-3.9-2.7-4.7-4.7-.4-1-.2-2 .2-2.7Z" />
  </>
);

const SocialTelegram = makeBrandSvg(
  <>
    <path d="M21 4.5 3.3 11.3c-.8.3-.8 1.4 0 1.7l4.4 1.5 1.7 5c.2.7 1.1.8 1.5.2l2.5-3.1 4.5 3.3c.6.4 1.5.1 1.7-.7L22 5.6c.2-.9-.5-1.4-1-1.1Z" />
    <path d="M8 14.5 18 7.5" />
  </>
);

const SocialSpotify = makeBrandSvg(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M7.8 9.6c2.8-.8 6-.6 8.6.7" />
    <path d="M8.5 12.6c2.3-.6 4.9-.4 7 .6" />
    <path d="M9.3 15.5c1.8-.4 3.8-.3 5.4.5" />
  </>
);

const SocialTwitch = makeBrandSvg(
  <>
    <path d="M4.5 3.5h16v11l-4 4h-4l-2.5 2.5v-2.5h-5.5V3.5Z" />
    <path d="M11 8v4" />
    <path d="M15.5 8v4" />
  </>
);

const SocialSoundCloud = makeBrandSvg(
  <>
    <path d="M9.5 17.5h8.2a3.3 3.3 0 0 0 .5-6.5A5.2 5.2 0 0 0 8.5 9.5" />
    <path d="M6.5 12v5.5" />
    <path d="M4 13.5v4" />
    <path d="M9 10.5v7" />
  </>
);

const SocialVimeo = makeBrandSvg(
  <path d="M3.5 9c1-1.6 2.3-2.5 3.4-2.5 1.4 0 2 1 2.4 3.2l.8 4.4c.3 1.2.7 1.7 1.2 1.7.7 0 2-1.2 3.3-3 1.3-1.9 1.9-3.3 1.9-4.1 0-.9-.5-1.4-1.5-1.4-.5 0-1 .1-1.5.3.9-2.7 2.5-4 4.7-4 1.6 0 2.5 1 2.5 3 0 2.2-1.5 5.3-4.2 8.9-2.6 3.5-4.8 5.2-6.6 5.2-1.4 0-2.4-1.2-3.1-3.6L5.7 12c-.3-1.2-.7-1.8-1.2-1.8-.3 0-.6.2-1 .5Z" />
);

/**
 * 48 curated folder & category icons (8 rows x 6 columns — exact multiple of 6).
 * Focused strictly on Folders, Media & Files, Organization, and Core Download Platforms.
 */
export const FOLDER_ICON_OPTIONS: ReadonlyArray<FolderIconOption> = [
  // Folders & Organization (12)
  {id: 'grid', Icon: LayoutGrid},
  {id: 'folder', Icon: FolderOpen},
  {id: 'folder_heart', Icon: FolderHeart},
  {id: 'folder_lock', Icon: FolderLock},
  {id: 'archive', Icon: Archive},
  {id: 'package', Icon: Package},

  {id: 'inbox', Icon: Inbox},
  {id: 'bookmark', Icon: Bookmark},
  {id: 'star', Icon: Star},
  {id: 'heart', Icon: Heart},
  {id: 'tag', Icon: Tag},
  {id: 'work', Icon: Briefcase},

  // Media & Files (18)
  {id: 'video', Icon: Video},
  {id: 'film', Icon: Film},
  {id: 'clapperboard', Icon: Clapperboard},
  {id: 'play_circle', Icon: PlayCircle},
  {id: 'music', Icon: Music},
  {id: 'headphones', Icon: Headphones},

  {id: 'audio_lines', Icon: AudioLines},
  {id: 'mic', Icon: Mic},
  {id: 'image', Icon: ImageIcon},
  {id: 'camera', Icon: Camera},
  {id: 'doc', Icon: FileText},
  {id: 'book', Icon: BookOpen},

  {id: 'file_video', Icon: FileVideo},
  {id: 'file_audio', Icon: FileAudio},
  {id: 'file_image', Icon: FileImage},
  {id: 'file_code', Icon: FileCode},
  {id: 'file_sheet', Icon: FileSpreadsheet},
  {id: 'layers', Icon: Layers},

  // Downloads, Cloud & Security (6)
  {id: 'download', Icon: Download},
  {id: 'cloud', Icon: Cloud},
  {id: 'share', Icon: Share2},
  {id: 'link', Icon: Link2},
  {id: 'lock', Icon: Lock},
  {id: 'shield', Icon: Shield},

  // Core Download & Media Platforms (12)
  {id: 'youtube', Icon: SocialYouTube},
  {id: 'instagram', Icon: SocialInstagram},
  {id: 'tiktok', Icon: SocialTikTok},
  {id: 'x_social', Icon: SocialX},
  {id: 'spotify', Icon: SocialSpotify},
  {id: 'soundcloud', Icon: SocialSoundCloud},

  {id: 'twitch', Icon: SocialTwitch},
  {id: 'vimeo', Icon: SocialVimeo},
  {id: 'telegram', Icon: SocialTelegram},
  {id: 'whatsapp', Icon: SocialWhatsApp},
  {id: 'globe', Icon: Globe},
  {id: 'sparkles', Icon: Sparkles},
];
