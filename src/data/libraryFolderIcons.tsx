import React from 'react';
import {
  Activity,
  Airplay,
  AlarmClock,
  Album,
  Anchor,
  Aperture,
  Apple,
  Archive,
  AtSign,
  Atom,
  AudioLines,
  Award,
  Baby,
  Backpack,
  BadgeCheck,
  Banknote,
  BarChart3,
  BatteryCharging,
  Bed,
  Bell,
  Bike,
  Binoculars,
  Bird,
  Bluetooth,
  Bomb,
  Bone,
  Book,
  BookMarked,
  BookOpen,
  Bookmark,
  Bot,
  Box,
  Brain,
  Briefcase,
  Brush,
  Bug,
  Building2,
  Bus,
  Cake,
  Calculator,
  Calendar,
  Camera,
  Candy,
  Car,
  Cast,
  Castle,
  Cat,
  ChartPie,
  CheckCircle2,
  ChefHat,
  Cherry,
  Church,
  CircleDollarSign,
  Clapperboard,
  ClipboardList,
  Clock,
  Cloud,
  CloudDownload,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Clover,
  Code,
  Code2,
  Coffee,
  Coins,
  Command,
  Compass,
  Contact,
  Cookie,
  Cpu,
  CreditCard,
  Croissant,
  Crop,
  Crosshair,
  Crown,
  CupSoda,
  Database,
  Diamond,
  Dice5,
  Disc3,
  Dna,
  Dog,
  Download,
  Droplet,
  Drum,
  Dumbbell,
  Ear,
  Earth,
  Egg,
  Eye,
  Fan,
  Feather,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Film,
  Filter,
  Fingerprint,
  FireExtinguisher,
  Fish,
  Flag,
  Flame,
  Flashlight,
  FlaskConical,
  Flower2,
  FolderHeart,
  FolderLock,
  FolderOpen,
  Footprints,
  Frame,
  Gamepad2,
  Gauge,
  Gavel,
  Gem,
  Ghost,
  Gift,
  GitBranch,
  Glasses,
  Globe,
  GraduationCap,
  Grape,
  Guitar,
  Hammer,
  HardDrive,
  Hash,
  Headphones,
  Heart,
  HeartPulse,
  HelpCircle,
  Hexagon,
  Highlighter,
  History,
  Home,
  Hourglass,
  IceCreamCone,
  Image as ImageIcon,
  Inbox,
  Infinity as InfinityIcon,
  Joystick,
  Key,
  Keyboard,
  Lamp,
  Landmark,
  Languages,
  Laptop,
  Layers,
  LayoutGrid,
  Leaf,
  Library,
  Lightbulb,
  Link2,
  ListMusic,
  Lock,
  Luggage,
  Magnet,
  Mail,
  Map,
  MapPin,
  Martini,
  Medal,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Mic,
  Microscope,
  Milk,
  Monitor,
  Moon,
  Mountain,
  MousePointerClick,
  Music,
  Navigation,
  Newspaper,
  NotebookPen,
  Nut,
  Octagon,
  Orbit,
  Package,
  PaintBucket,
  Paintbrush,
  Palette,
  Palmtree,
  Paperclip,
  PartyPopper,
  PawPrint,
  PenTool,
  Pencil,
  Percent,
  Phone,
  Piano,
  PictureInPicture2,
  PiggyBank,
  Pill,
  Pin,
  Pizza,
  Plane,
  PlayCircle,
  Plug,
  Podcast,
  Popcorn,
  Printer,
  Puzzle,
  QrCode,
  Quote,
  Radar,
  Radio,
  Rainbow,
  Receipt,
  Recycle,
  Repeat,
  Rocket,
  RotateCw,
  Ruler,
  Sailboat,
  Sandwich,
  Satellite,
  Save,
  Scale,
  ScanLine,
  School,
  Scissors,
  ScrollText,
  Search,
  Send,
  Server,
  Settings,
  Shapes,
  Share2,
  Shield,
  Ship,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Shovel,
  ShowerHead,
  Shuffle,
  Sigma,
  Signal,
  Siren,
  Skull,
  Smartphone,
  Smile,
  Snowflake,
  Sofa,
  Soup,
  Sparkles,
  Speaker,
  Sprout,
  Stamp,
  Star,
  Stethoscope,
  Sticker,
  Store,
  Sun,
  Sunrise,
  Sunset,
  Swords,
  Syringe,
  Tablet,
  Tag,
  Target,
  Tent,
  Terminal,
  Theater,
  Thermometer,
  ThumbsUp,
  Ticket,
  Timer,
  Tornado,
  Tractor,
  TrainFront,
  Trash2,
  TreePine,
  TrendingUp,
  Trophy,
  Truck,
  Tv,
  Umbrella,
  Upload,
  Usb,
  User,
  Users,
  Utensils,
  Vault,
  Video,
  Voicemail,
  Volume2,
  Wallet,
  Wand2,
  Watch,
  Waves,
  Webcam,
  Wheat,
  Wifi,
  Wind,
  Wine,
  Wrench,
  Zap,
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

// 18 crisp monochrome social media & platform icons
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
  <>
    <path d="M4 4l6.8 8.3L4.4 20h2.2l5.2-6.1L16.5 20H20l-7.1-8.7L19 4h-2.2l-4.8 5.6L7.5 4H4Z" />
  </>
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

const SocialDiscord = makeBrandSvg(
  <>
    <path d="M8.5 6.5c2.2-.5 4.8-.5 7 0l.8-1.5c1.8.5 3.1 1.4 4 2.6.8 2.8 1.1 5.7.9 8.7-1.4 1.1-2.9 1.9-4.5 2.4l-.9-1.5c-2.5.6-5.1.6-7.6 0l-.9 1.5c-1.6-.5-3.1-1.3-4.5-2.4-.2-3 .1-5.9.9-8.7.9-1.2 2.2-2.1 4-2.6l.8 1.5Z" />
    <circle cx="9.5" cy="12.5" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="14.5" cy="12.5" r="1.2" fill="currentColor" stroke="none" />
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

const SocialReddit = makeBrandSvg(
  <>
    <circle cx="12" cy="14" r="6.5" />
    <path d="M12 7.5 14 4l3.5.8" />
    <circle cx="18.2" cy="5" r="1.1" />
    <circle cx="9.6" cy="13.2" r="1" fill="currentColor" stroke="none" />
    <circle cx="14.4" cy="13.2" r="1" fill="currentColor" stroke="none" />
    <path d="M9.5 16.5c1.4 1 3.6 1 5 0" />
  </>
);

const SocialLinkedIn = makeBrandSvg(
  <>
    <rect x="3" y="3" width="18" height="18" rx="3.5" />
    <path d="M8 10.5V16.5" />
    <circle cx="8" cy="7.5" r="0.9" fill="currentColor" stroke="none" />
    <path d="M11.8 16.5v-3.5a2.2 2.2 0 0 1 4.4 0v3.5" />
    <path d="M11.8 10.5v6" />
  </>
);

const SocialGitHub = makeBrandSvg(
  <path d="M9 19c-4 1.3-4-2-5.5-2.5M15 21v-3.5c0-1 .1-1.5-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.5-.6 1.2-.5 2V21" />
);

const SocialPinterest = makeBrandSvg(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M10.5 18.5 12 12" />
    <path d="M9.5 12.5a3.5 3.5 0 1 1 5.2 2.8c-1 .5-2.2.2-2.7-.6" />
  </>
);

const SocialSnapchat = makeBrandSvg(
  <path d="M12 4.5c2.6 0 4.4 1.9 4.4 4.8v1.5l1.5.5c.3.1.4.6.1.8l-1.4.8c.5 1.6 1.7 2.8 3.2 3.3-.4.8-1.4 1.2-2.6 1.3-.3.8-.7 1.3-1.4 1.3-.9 0-1.7-.5-3.8-.5s-2.9.5-3.8.5c-.7 0-1.1-.5-1.4-1.3-1.2-.1-2.2-.5-2.6-1.3 1.5-.5 2.7-1.7 3.2-3.3L6 12.1c-.3-.2-.2-.7.1-.8l1.5-.5V9.3C7.6 6.4 9.4 4.5 12 4.5Z" />
);

const SocialFacebook = makeBrandSvg(
  <>
    <rect x="3" y="3" width="18" height="18" rx="4" />
    <path d="M14.5 8h-1.8c-1 0-1.7.7-1.7 1.8V21" />
    <path d="M9.5 13h5" />
  </>
);

const SocialThreads = makeBrandSvg(
  <>
    <path d="M19 11.5c0-4.2-3-7.5-7-7.5-4.3 0-7.5 3.3-7.5 8s3.2 8 7.6 8c2.6 0 4.8-1 6.2-2.7" />
    <path d="M15.2 11.2c0-2-1.4-3.2-3.2-3.2-1.5 0-2.6.8-3 2" />
    <path d="M15.2 11.2c0 2.7-1.4 4.3-3.5 4.3-1.6 0-2.7-.9-2.7-2.2 0-1.4 1.3-2.3 3.2-2.3 1.4 0 2.4.4 3 1.1" />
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
 * 240 curated folder & category icons (40 rows x 6 columns — exact multiple of 6).
 * Preserves all original 37 Morph icon IDs + 18 Social Media icons + 185 extra Lucide icons.
 */
export const FOLDER_ICON_OPTIONS: ReadonlyArray<FolderIconOption> = [
  // Original 37 core IDs (backward-compatible)
  {id: 'grid', Icon: LayoutGrid},
  {id: 'folder', Icon: FolderOpen},
  {id: 'work', Icon: Briefcase},
  {id: 'heart', Icon: Heart},
  {id: 'star', Icon: Star},
  {id: 'bookmark', Icon: Bookmark},

  {id: 'flame', Icon: Flame},
  {id: 'zap', Icon: Zap},
  {id: 'music', Icon: Music},
  {id: 'headphones', Icon: Headphones},
  {id: 'video', Icon: Video},
  {id: 'film', Icon: Film},

  {id: 'camera', Icon: Camera},
  {id: 'image', Icon: ImageIcon},
  {id: 'doc', Icon: FileText},
  {id: 'book', Icon: BookOpen},
  {id: 'archive', Icon: Archive},
  {id: 'package', Icon: Package},

  {id: 'code', Icon: Code},
  {id: 'terminal', Icon: Terminal},
  {id: 'cpu', Icon: Cpu},
  {id: 'globe', Icon: Globe},
  {id: 'share', Icon: Share2},
  {id: 'send', Icon: Send},

  {id: 'download', Icon: Download},
  {id: 'cloud', Icon: Cloud},
  {id: 'lock', Icon: Lock},
  {id: 'shield', Icon: Shield},
  {id: 'key', Icon: Key},
  {id: 'award', Icon: Award},

  {id: 'gift', Icon: Gift},
  {id: 'bag', Icon: ShoppingBag},
  {id: 'coffee', Icon: Coffee},
  {id: 'game', Icon: Gamepad2},
  {id: 'palette', Icon: Palette},
  {id: 'compass', Icon: Compass},

  // Social Media & Platforms (18 icons)
  {id: 'pin', Icon: MapPin},
  {id: 'youtube', Icon: SocialYouTube},
  {id: 'instagram', Icon: SocialInstagram},
  {id: 'tiktok', Icon: SocialTikTok},
  {id: 'x_social', Icon: SocialX},
  {id: 'whatsapp', Icon: SocialWhatsApp},

  {id: 'telegram', Icon: SocialTelegram},
  {id: 'discord', Icon: SocialDiscord},
  {id: 'spotify', Icon: SocialSpotify},
  {id: 'twitch', Icon: SocialTwitch},
  {id: 'reddit', Icon: SocialReddit},
  {id: 'linkedin', Icon: SocialLinkedIn},

  {id: 'github', Icon: SocialGitHub},
  {id: 'pinterest', Icon: SocialPinterest},
  {id: 'snapchat', Icon: SocialSnapchat},
  {id: 'facebook', Icon: SocialFacebook},
  {id: 'threads', Icon: SocialThreads},
  {id: 'soundcloud', Icon: SocialSoundCloud},

  // Media, Audio & Creative (36 icons)
  {id: 'vimeo', Icon: SocialVimeo},
  {id: 'clapperboard', Icon: Clapperboard},
  {id: 'play_circle', Icon: PlayCircle},
  {id: 'tv', Icon: Tv},
  {id: 'airplay', Icon: Airplay},
  {id: 'cast', Icon: Cast},

  {id: 'audio_lines', Icon: AudioLines},
  {id: 'disc', Icon: Disc3},
  {id: 'album', Icon: Album},
  {id: 'list_music', Icon: ListMusic},
  {id: 'mic', Icon: Mic},
  {id: 'podcast', Icon: Podcast},

  {id: 'radio', Icon: Radio},
  {id: 'speaker', Icon: Speaker},
  {id: 'volume', Icon: Volume2},
  {id: 'guitar', Icon: Guitar},
  {id: 'piano', Icon: Piano},
  {id: 'drum', Icon: Drum},

  {id: 'aperture', Icon: Aperture},
  {id: 'crop', Icon: Crop},
  {id: 'frame', Icon: Frame},
  {id: 'pip', Icon: PictureInPicture2},
  {id: 'brush', Icon: Brush},
  {id: 'paintbrush', Icon: Paintbrush},

  {id: 'paint_bucket', Icon: PaintBucket},
  {id: 'pen_tool', Icon: PenTool},
  {id: 'pencil', Icon: Pencil},
  {id: 'highlighter', Icon: Highlighter},
  {id: 'scissors', Icon: Scissors},
  {id: 'wand', Icon: Wand2},

  {id: 'sparkles', Icon: Sparkles},
  {id: 'layers', Icon: Layers},
  {id: 'shapes', Icon: Shapes},
  {id: 'sticker', Icon: Sticker},
  {id: 'stamp', Icon: Stamp},
  {id: 'theater', Icon: Theater},

  // Files, Folders & Office (30 icons)
  {id: 'folder_heart', Icon: FolderHeart},
  {id: 'folder_lock', Icon: FolderLock},
  {id: 'file_image', Icon: FileImage},
  {id: 'file_video', Icon: FileVideo},
  {id: 'file_audio', Icon: FileAudio},
  {id: 'file_code', Icon: FileCode},

  {id: 'file_sheet', Icon: FileSpreadsheet},
  {id: 'book_icon', Icon: Book},
  {id: 'book_marked', Icon: BookMarked},
  {id: 'library', Icon: Library},
  {id: 'notebook', Icon: NotebookPen},
  {id: 'scroll', Icon: ScrollText},

  {id: 'newspaper', Icon: Newspaper},
  {id: 'clipboard', Icon: ClipboardList},
  {id: 'paperclip', Icon: Paperclip},
  {id: 'inbox', Icon: Inbox},
  {id: 'mail', Icon: Mail},
  {id: 'message_circle', Icon: MessageCircle},

  {id: 'message_square', Icon: MessageSquare},
  {id: 'at_sign', Icon: AtSign},
  {id: 'hash', Icon: Hash},
  {id: 'link', Icon: Link2},
  {id: 'quote', Icon: Quote},
  {id: 'tag', Icon: Tag},

  {id: 'pin_tack', Icon: Pin},
  {id: 'save', Icon: Save},
  {id: 'upload', Icon: Upload},
  {id: 'cloud_download', Icon: CloudDownload},
  {id: 'printer', Icon: Printer},
  {id: 'qr_code', Icon: QrCode},

  // Tech, Devices & Dev (30 icons)
  {id: 'smartphone', Icon: Smartphone},
  {id: 'tablet', Icon: Tablet},
  {id: 'laptop', Icon: Laptop},
  {id: 'monitor', Icon: Monitor},
  {id: 'watch', Icon: Watch},
  {id: 'keyboard', Icon: Keyboard},

  {id: 'hard_drive', Icon: HardDrive},
  {id: 'database', Icon: Database},
  {id: 'server', Icon: Server},
  {id: 'usb', Icon: Usb},
  {id: 'plug', Icon: Plug},
  {id: 'battery', Icon: BatteryCharging},

  {id: 'wifi', Icon: Wifi},
  {id: 'bluetooth', Icon: Bluetooth},
  {id: 'signal', Icon: Signal},
  {id: 'satellite', Icon: Satellite},
  {id: 'radar', Icon: Radar},
  {id: 'webcam', Icon: Webcam},

  {id: 'code2', Icon: Code2},
  {id: 'git_branch', Icon: GitBranch},
  {id: 'command', Icon: Command},
  {id: 'bot', Icon: Bot},
  {id: 'bug', Icon: Bug},
  {id: 'wrench', Icon: Wrench},

  {id: 'settings', Icon: Settings},
  {id: 'filter', Icon: Filter},
  {id: 'search', Icon: Search},
  {id: 'scan', Icon: ScanLine},
  {id: 'fingerprint', Icon: Fingerprint},
  {id: 'vault', Icon: Vault},

  // Finance, Shopping & Business (18 icons)
  {id: 'wallet', Icon: Wallet},
  {id: 'credit_card', Icon: CreditCard},
  {id: 'banknote', Icon: Banknote},
  {id: 'coins', Icon: Coins},
  {id: 'dollar', Icon: CircleDollarSign},
  {id: 'piggy_bank', Icon: PiggyBank},

  {id: 'shopping_cart', Icon: ShoppingCart},
  {id: 'store', Icon: Store},
  {id: 'receipt', Icon: Receipt},
  {id: 'percent', Icon: Percent},
  {id: 'trending_up', Icon: TrendingUp},
  {id: 'bar_chart', Icon: BarChart3},

  {id: 'pie_chart', Icon: ChartPie},
  {id: 'calculator', Icon: Calculator},
  {id: 'building', Icon: Building2},
  {id: 'landmark', Icon: Landmark},
  {id: 'gavel', Icon: Gavel},
  {id: 'scale', Icon: Scale},

  // Travel, Transport & Places (18 icons)
  {id: 'plane', Icon: Plane},
  {id: 'car', Icon: Car},
  {id: 'bus', Icon: Bus},
  {id: 'train', Icon: TrainFront},
  {id: 'truck', Icon: Truck},
  {id: 'bike', Icon: Bike},

  {id: 'ship', Icon: Ship},
  {id: 'sailboat', Icon: Sailboat},
  {id: 'rocket', Icon: Rocket},
  {id: 'tractor', Icon: Tractor},
  {id: 'luggage', Icon: Luggage},
  {id: 'map', Icon: Map},

  {id: 'navigation', Icon: Navigation},
  {id: 'earth', Icon: Earth},
  {id: 'mountain', Icon: Mountain},
  {id: 'tent', Icon: Tent},
  {id: 'castle', Icon: Castle},
  {id: 'home', Icon: Home},

  // Nature, Weather & Animals (24 icons)
  {id: 'sun', Icon: Sun},
  {id: 'moon', Icon: Moon},
  {id: 'sunrise', Icon: Sunrise},
  {id: 'sunset', Icon: Sunset},
  {id: 'cloud_rain', Icon: CloudRain},
  {id: 'cloud_snow', Icon: CloudSnow},

  {id: 'cloud_lightning', Icon: CloudLightning},
  {id: 'snowflake', Icon: Snowflake},
  {id: 'wind', Icon: Wind},
  {id: 'tornado', Icon: Tornado},
  {id: 'rainbow', Icon: Rainbow},
  {id: 'droplet', Icon: Droplet},

  {id: 'waves', Icon: Waves},
  {id: 'leaf', Icon: Leaf},
  {id: 'sprout', Icon: Sprout},
  {id: 'tree', Icon: TreePine},
  {id: 'palm', Icon: Palmtree},
  {id: 'flower', Icon: Flower2},

  {id: 'clover', Icon: Clover},
  {id: 'cat', Icon: Cat},
  {id: 'dog', Icon: Dog},
  {id: 'bird', Icon: Bird},
  {id: 'fish', Icon: Fish},
  {id: 'paw', Icon: PawPrint},

  // Food & Drink (18 icons)
  {id: 'utensils', Icon: Utensils},
  {id: 'chef_hat', Icon: ChefHat},
  {id: 'pizza', Icon: Pizza},
  {id: 'sandwich', Icon: Sandwich},
  {id: 'soup', Icon: Soup},
  {id: 'cake', Icon: Cake},

  {id: 'croissant', Icon: Croissant},
  {id: 'cookie', Icon: Cookie},
  {id: 'candy', Icon: Candy},
  {id: 'ice_cream', Icon: IceCreamCone},
  {id: 'popcorn', Icon: Popcorn},
  {id: 'apple_fruit', Icon: Apple},

  {id: 'cherry', Icon: Cherry},
  {id: 'grape', Icon: Grape},
  {id: 'egg', Icon: Egg},
  {id: 'cup_soda', Icon: CupSoda},
  {id: 'wine', Icon: Wine},
  {id: 'martini', Icon: Martini},

  // Lifestyle, Sports, Health, Education & Misc (42 icons)
  {id: 'trophy', Icon: Trophy},
  {id: 'medal', Icon: Medal},
  {id: 'crown', Icon: Crown},
  {id: 'gem', Icon: Gem},
  {id: 'diamond', Icon: Diamond},
  {id: 'target', Icon: Target},

  {id: 'dumbbell', Icon: Dumbbell},
  {id: 'activity', Icon: Activity},
  {id: 'heart_pulse', Icon: HeartPulse},
  {id: 'stethoscope', Icon: Stethoscope},
  {id: 'pill', Icon: Pill},
  {id: 'syringe', Icon: Syringe},

  {id: 'brain', Icon: Brain},
  {id: 'dna', Icon: Dna},
  {id: 'atom', Icon: Atom},
  {id: 'flask', Icon: FlaskConical},
  {id: 'microscope', Icon: Microscope},
  {id: 'graduation', Icon: GraduationCap},

  {id: 'school', Icon: School},
  {id: 'backpack', Icon: Backpack},
  {id: 'languages', Icon: Languages},
  {id: 'lightbulb', Icon: Lightbulb},
  {id: 'puzzle', Icon: Puzzle},
  {id: 'dice', Icon: Dice5},

  {id: 'joystick', Icon: Joystick},
  {id: 'swords', Icon: Swords},
  {id: 'ghost', Icon: Ghost},
  {id: 'skull', Icon: Skull},
  {id: 'party', Icon: PartyPopper},
  {id: 'ticket', Icon: Ticket},

  {id: 'user', Icon: User},
  {id: 'users', Icon: Users},
  {id: 'contact', Icon: Contact},
  {id: 'baby', Icon: Baby},
  {id: 'smile', Icon: Smile},
  {id: 'thumbs_up', Icon: ThumbsUp},

  {id: 'bell', Icon: Bell},
  {id: 'megaphone', Icon: Megaphone},
  {id: 'phone', Icon: Phone},
  {id: 'voicemail', Icon: Voicemail},
  {id: 'calendar', Icon: Calendar},
  {id: 'clock', Icon: Clock},

  {id: 'alarm', Icon: AlarmClock},
  {id: 'timer', Icon: Timer},
  {id: 'hourglass', Icon: Hourglass},
  {id: 'history', Icon: History},
  {id: 'flag', Icon: Flag},
  {id: 'anchor', Icon: Anchor},

  {id: 'umbrella', Icon: Umbrella},
  {id: 'shirt', Icon: Shirt},
  {id: 'glasses', Icon: Glasses},
  {id: 'bed', Icon: Bed},
  {id: 'sofa', Icon: Sofa},
  {id: 'lamp', Icon: Lamp},

  {id: 'hammer', Icon: Hammer},
  {id: 'ruler', Icon: Ruler},
  {id: 'magnet', Icon: Magnet},
  {id: 'flashlight', Icon: Flashlight},
  {id: 'binoculars', Icon: Binoculars},
  {id: 'feather', Icon: Feather},

  {id: 'eye', Icon: Eye},
  {id: 'ear', Icon: Ear},
  {id: 'footprints', Icon: Footprints},
  {id: 'bone', Icon: Bone},
  {id: 'milk', Icon: Milk},
  {id: 'wheat', Icon: Wheat},

  {id: 'box', Icon: Box},
  {id: 'church', Icon: Church},
  {id: 'siren', Icon: Siren},
  {id: 'bomb', Icon: Bomb},
  {id: 'fire_ext', Icon: FireExtinguisher},
  {id: 'fan', Icon: Fan},

  {id: 'shower', Icon: ShowerHead},
  {id: 'shovel', Icon: Shovel},
  {id: 'nut', Icon: Nut},
  {id: 'thermometer', Icon: Thermometer},
  {id: 'gauge', Icon: Gauge},
  {id: 'crosshair', Icon: Crosshair},

  {id: 'orbit', Icon: Orbit},
  {id: 'hexagon', Icon: Hexagon},
  {id: 'octagon', Icon: Octagon},
  {id: 'infinity', Icon: InfinityIcon},
  {id: 'sigma', Icon: Sigma},
  {id: 'recycle', Icon: Recycle},

  {id: 'badge_check', Icon: BadgeCheck},
  {id: 'check_circle', Icon: CheckCircle2},
  {id: 'help_circle', Icon: HelpCircle},
  {id: 'repeat', Icon: Repeat},
  {id: 'shuffle', Icon: Shuffle},
  {id: 'rotate_cw', Icon: RotateCw},
];
