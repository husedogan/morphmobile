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

const ACTIVE_FOLDER_ICON_IDS: ReadonlySet<string> = new Set(
  FOLDER_ICON_OPTIONS.map((o) => o.id)
);

/**
 * Legacy icon ID aliases preserved from the pre-v1.4.7 318-icon catalog (270 removed IDs).
 * Maps each retired icon ID to the semantically closest active icon in FOLDER_ICON_OPTIONS
 * so existing users' saved folder icons seamlessly migrate instead of resetting.
 */
export const LEGACY_FOLDER_ICON_ALIASES: Record<string, string> = {
  // Core & highlights
  flame: 'sparkles',
  zap: 'sparkles',
  code: 'file_code',
  terminal: 'file_code',
  cpu: 'file_code',
  send: 'share',
  key: 'lock',
  award: 'star',
  gift: 'heart',
  bag: 'package',
  coffee: 'star',
  game: 'play_circle',
  palette: 'image',
  compass: 'globe',
  pin: 'bookmark',

  // Social & platforms
  discord: 'share',
  reddit: 'globe',
  linkedin: 'work',
  github: 'file_code',
  pinterest: 'image',
  snapchat: 'camera',
  facebook: 'share',
  threads: 'share',

  // Video, TV & Audio
  tv: 'video',
  airplay: 'play_circle',
  cast: 'play_circle',
  disc: 'music',
  album: 'music',
  list_music: 'music',
  podcast: 'mic',
  radio: 'audio_lines',
  speaker: 'audio_lines',
  volume: 'audio_lines',
  guitar: 'music',
  piano: 'music',
  drum: 'music',

  // Photo, Design & Creative
  aperture: 'camera',
  crop: 'image',
  frame: 'image',
  pip: 'video',
  brush: 'sparkles',
  paintbrush: 'sparkles',
  paint_bucket: 'image',
  pen_tool: 'doc',
  pencil: 'doc',
  highlighter: 'doc',
  scissors: 'layers',
  wand: 'sparkles',
  shapes: 'layers',
  sticker: 'sparkles',
  stamp: 'tag',
  theater: 'film',

  // Documents, Books & Messaging
  book_icon: 'book',
  book_marked: 'bookmark',
  library: 'book',
  notebook: 'book',
  scroll: 'doc',
  newspaper: 'doc',
  clipboard: 'doc',
  paperclip: 'link',
  mail: 'inbox',
  message_circle: 'whatsapp',
  message_square: 'telegram',
  at_sign: 'inbox',
  hash: 'tag',
  quote: 'doc',
  pin_tack: 'bookmark',
  save: 'download',
  upload: 'cloud',
  cloud_download: 'download',
  printer: 'doc',
  qr_code: 'link',

  // Hardware, Tech & Dev
  smartphone: 'share',
  tablet: 'layers',
  laptop: 'work',
  monitor: 'video',
  watch: 'star',
  keyboard: 'file_code',
  hard_drive: 'archive',
  database: 'archive',
  server: 'cloud',
  usb: 'link',
  plug: 'link',
  battery: 'sparkles',
  wifi: 'globe',
  bluetooth: 'share',
  signal: 'globe',
  satellite: 'globe',
  radar: 'globe',
  webcam: 'camera',
  code2: 'file_code',
  git_branch: 'file_code',
  command: 'file_code',
  bot: 'sparkles',
  bug: 'file_code',
  wrench: 'work',
  settings: 'layers',
  filter: 'layers',
  search: 'globe',
  scan: 'camera',
  fingerprint: 'lock',
  vault: 'folder_lock',

  // Finance, Shopping & Business
  wallet: 'work',
  credit_card: 'work',
  banknote: 'work',
  coins: 'work',
  dollar: 'work',
  piggy_bank: 'work',
  shopping_cart: 'package',
  store: 'package',
  receipt: 'file_sheet',
  percent: 'file_sheet',
  trending_up: 'file_sheet',
  bar_chart: 'file_sheet',
  pie_chart: 'file_sheet',
  calculator: 'file_sheet',
  building: 'work',
  landmark: 'work',
  gavel: 'shield',
  scale: 'shield',

  // Travel, Transport & Places
  plane: 'globe',
  car: 'globe',
  bus: 'globe',
  train: 'globe',
  truck: 'package',
  bike: 'globe',
  ship: 'globe',
  sailboat: 'globe',
  rocket: 'sparkles',
  tractor: 'package',
  luggage: 'package',
  map: 'globe',
  navigation: 'globe',
  earth: 'globe',
  mountain: 'image',
  tent: 'globe',
  castle: 'star',
  home: 'folder',

  // Weather & Nature
  sun: 'sparkles',
  moon: 'sparkles',
  sunrise: 'sparkles',
  sunset: 'sparkles',
  cloud_rain: 'cloud',
  cloud_snow: 'cloud',
  cloud_lightning: 'cloud',
  snowflake: 'sparkles',
  wind: 'cloud',
  tornado: 'cloud',
  rainbow: 'sparkles',
  droplet: 'cloud',
  waves: 'audio_lines',
  leaf: 'sparkles',
  sprout: 'sparkles',
  tree: 'image',
  palm: 'image',
  flower: 'heart',
  clover: 'star',

  // Animals & Food
  cat: 'heart',
  dog: 'heart',
  bird: 'heart',
  fish: 'heart',
  paw: 'heart',
  utensils: 'star',
  chef_hat: 'star',
  pizza: 'star',
  sandwich: 'star',
  soup: 'star',
  cake: 'heart',
  croissant: 'star',
  cookie: 'star',
  candy: 'heart',
  ice_cream: 'heart',
  popcorn: 'film',
  apple_fruit: 'star',
  cherry: 'heart',
  grape: 'star',
  egg: 'star',
  cup_soda: 'star',
  wine: 'star',
  martini: 'star',

  // Achievements, Fitness, Health & Science
  trophy: 'star',
  medal: 'star',
  crown: 'star',
  gem: 'sparkles',
  diamond: 'sparkles',
  target: 'star',
  dumbbell: 'star',
  activity: 'audio_lines',
  heart_pulse: 'heart',
  stethoscope: 'heart',
  pill: 'heart',
  syringe: 'shield',
  brain: 'sparkles',
  dna: 'sparkles',
  atom: 'sparkles',
  flask: 'sparkles',
  microscope: 'sparkles',

  // Education & Fun
  graduation: 'book',
  school: 'book',
  backpack: 'package',
  languages: 'globe',
  lightbulb: 'sparkles',
  puzzle: 'grid',
  dice: 'grid',
  joystick: 'play_circle',
  swords: 'shield',
  ghost: 'sparkles',
  skull: 'shield',
  party: 'sparkles',
  ticket: 'film',

  // People, Communication & Time
  user: 'folder_heart',
  users: 'share',
  contact: 'inbox',
  baby: 'heart',
  smile: 'heart',
  thumbs_up: 'heart',
  bell: 'star',
  megaphone: 'share',
  phone: 'whatsapp',
  voicemail: 'mic',
  calendar: 'bookmark',
  clock: 'archive',
  alarm: 'star',
  timer: 'play_circle',
  hourglass: 'archive',
  history: 'archive',
  flag: 'bookmark',
  anchor: 'link',

  // Everyday Objects & Misc
  umbrella: 'shield',
  shirt: 'tag',
  glasses: 'camera',
  bed: 'folder',
  sofa: 'folder',
  lamp: 'sparkles',
  hammer: 'work',
  ruler: 'layers',
  magnet: 'link',
  flashlight: 'sparkles',
  binoculars: 'camera',
  feather: 'doc',
  eye: 'camera',
  ear: 'headphones',
  footprints: 'globe',
  bone: 'heart',
  milk: 'package',
  wheat: 'package',
  box: 'package',
  church: 'star',
  siren: 'shield',
  bomb: 'sparkles',
  fire_ext: 'shield',
  fan: 'sparkles',
  shower: 'cloud',
  shovel: 'work',
  nut: 'work',
  thermometer: 'sparkles',
  gauge: 'play_circle',
  crosshair: 'camera',
  orbit: 'globe',
  hexagon: 'grid',
  octagon: 'shield',
  infinity: 'link',
  sigma: 'file_sheet',
  recycle: 'archive',
  badge_check: 'shield',
  check_circle: 'star',
  help_circle: 'bookmark',
  repeat: 'play_circle',
  shuffle: 'music',
  rotate_cw: 'play_circle',
};

/**
 * Resolves a stored folder icon ID against the active 48-icon catalog,
 * transparently migrating any retired icon ID via LEGACY_FOLDER_ICON_ALIASES.
 */
export function resolveFolderIconId(id?: string | null): string | undefined {
  if (!id) return undefined;
  if (ACTIVE_FOLDER_ICON_IDS.has(id)) return id;
  const alias = LEGACY_FOLDER_ICON_ALIASES[id];
  if (alias && ACTIVE_FOLDER_ICON_IDS.has(alias)) return alias;
  return undefined;
}
