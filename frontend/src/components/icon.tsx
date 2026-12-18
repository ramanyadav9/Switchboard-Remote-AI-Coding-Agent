import type { CSSProperties } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, ArrowUpRight, AudioLines, BookOpen, Bot, Brain,
  BrainCircuit, Cable, ChartColumn, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Circle,
  CircleAlert, CircleCheck, CircleHelp, CircleSlash, CircleStop, CircleX, Clock, Code, Coins, Copy, Cpu,
  CreditCard, Database, Diff, Download, Ellipsis, Eraser, ExternalLink, Eye, EyeOff, FileText, FileUp,
  FlaskConical, Folder, FolderOpen, FolderTree, FolderX, Gauge, GitBranch, Globe, GraduationCap, Hand,
  Headset, House, Info, Key, KeyRound, Languages, LayoutDashboard, LayoutGrid, Lightbulb, Link, Lock, LogIn,
  LogOut, Menu, MessageCircle, MessageSquare, MessagesSquare, Mic, Monitor, Moon, Network, NotebookPen,
  Paperclip, PanelLeft, PenLine, Pencil, Pin, Plug, Plus, RefreshCw, Save, Search, Send, Server, Settings,
  Shield, ShieldCheck, Shrink, SlidersHorizontal, Sparkles, Square, SquarePen, Sun, Telescope, Terminal,
  Trash2, TriangleAlert, Undo2, Unlink, Upload, User, Wifi, WifiOff, X, Zap, FilePen, Replace, Wrench,
  ShieldQuestion, Radio, FileCode, Mail, Cloud, Compass, Wind, Users, Route, Laptop, MonitorSmartphone, ChartLine,
  type LucideIcon,
} from "lucide-react";

/**
 * One icon vocabulary for the whole app (Lucide, consistent stroke).
 * Names are the Material Symbols names the app used before, so every icon keeps
 * its original meaning; a few new names are added for the redesigned shell.
 */
const ICONS: Record<string, LucideIcon> = {
  // navigation & actions
  add: Plus,
  close: X,
  menu: Menu,
  home: House,
  dashboard: LayoutDashboard,
  settings: Settings,
  tune: SlidersHorizontal,
  logout: LogOut,
  login: LogIn,
  arrow_back: ArrowLeft,
  arrow_forward: ArrowRight,
  arrow_upward: ArrowUp,
  arrow_downward: ArrowDown,
  arrow_outward: ArrowUpRight,
  north_east: ArrowUpRight,
  swap_vert: ArrowUpDown,
  chevron_right: ChevronRight,
  chevron_left: ChevronLeft,
  expand_more: ChevronDown,
  expand_less: ChevronUp,
  more_horiz: Ellipsis,
  open_in_new: ExternalLink,
  refresh: RefreshCw,
  undo: Undo2,
  edit: Pencil,
  edit_square: SquarePen,
  draw: PenLine,
  edit_note: NotebookPen,
  delete: Trash2,
  delete_sweep: Eraser,
  save: Save,
  download: Download,
  upload: Upload,
  upload_file: FileUp,
  attach_file: Paperclip,
  content_copy: Copy,
  link: Link,
  link_off: Unlink,
  search: Search,
  send: Send,
  stop: Square,
  stop_circle: CircleStop,
  push_pin: Pin,
  sidebar: PanelLeft,
  schedule: Clock,

  // status
  check: Check,
  check_circle: CircleCheck,
  cancel: CircleX,
  error: CircleAlert,
  warning: TriangleAlert,
  info: Info,
  help: CircleHelp,
  hide_source: CircleSlash,
  visibility: Eye,
  visibility_off: EyeOff,
  lock: Lock,
  shield: Shield,
  verified_user: ShieldCheck,
  wifi: Wifi,
  wifi_off: WifiOff,

  // product concepts
  chat: MessageSquare,
  chat_bubble: MessageCircle,
  forum: MessagesSquare,
  terminal: Terminal,
  smart_toy: Bot,
  support_agent: Headset,
  psychology: Brain,
  model_training: BrainCircuit,
  memory: Cpu,
  science: FlaskConical,
  travel_explore: Globe,
  telescope: Telescope,
  auto_awesome: Sparkles,
  auto_stories: BookOpen,
  menu_book: BookOpen,
  description: FileText,
  folder: Folder,
  folder_open: FolderOpen,
  folder_off: FolderX,
  account_tree: FolderTree,
  difference: Diff,
  code: Code,
  dns: Server,
  hub: Network,
  dataset: LayoutGrid,
  database: Database,
  computer: Monitor,
  electrical_services: Plug,
  settings_ethernet: Cable,
  bolt: Zap,
  speed: Gauge,
  bar_chart: ChartColumn,
  token: Coins,
  payments: CreditCard,
  key: Key,
  vpn_key: KeyRound,
  person: User,
  mic: Mic,
  graphic_eq: AudioLines,
  translate: Languages,
  school: GraduationCap,
  lightbulb: Lightbulb,
  front_hand: Hand,
  compress: Shrink,
  branch: GitBranch,
  edit_document: FilePen,
  find_replace: Replace,
  build: Wrench,
  shield_question: ShieldQuestion,
  stream: Radio,
  tips_and_updates: Lightbulb,
  integration_instructions: FileCode,
  security: ShieldCheck,
  mail: Mail,
  cloud: Cloud,
  explore: Compass,
  air: Wind,
  groups: Users,
  route: Route,
  laptop_mac: Laptop,
  desktop_windows: Monitor,
  devices: MonitorSmartphone,
  analytics: ChartLine,
  light_mode: Sun,
  dark_mode: Moon,
};

export type IconName = keyof typeof ICONS | (string & {});

export function Icon({
  name,
  size = 16,
  strokeWidth = 1.75,
  className,
  style,
  title,
}: {
  name?: IconName | null;
  size?: number;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
  title?: string;
}) {
  const Cmp = (name && ICONS[name]) || Circle;
  if (name && !ICONS[name] && process.env.NODE_ENV !== "production") {
    console.warn(`[Icon] no mapping for "${name}"`);
  }
  return (
    <Cmp
      size={size}
      strokeWidth={strokeWidth}
      className={["shrink-0", className].filter(Boolean).join(" ")}
      style={style}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      role={title ? "img" : undefined}
    />
  );
}

/** Device icon for an agent's reported OS string ("Linux", "Darwin", "Windows", …). */
export function osIcon(os?: string | null): IconName {
  const lower = (os || "").toLowerCase();
  if (lower.includes("linux")) return "computer";
  if (lower.includes("darwin") || lower.includes("macos") || lower.includes("mac")) return "laptop_mac";
  if (lower.includes("windows") || lower.includes("win")) return "desktop_windows";
  return "devices";
}
