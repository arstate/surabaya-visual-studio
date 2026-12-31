export type StudioModule =
  | "beranda"
  | "performa"
  | "brief"
  | "uji"
  | "panduan"
  | "radar"
  | "review"
  | "chat"
  | "profil";

export type UserRole = "Magang / Desainer" | "Admin IKP" | "Reviewer / Atasan";

export interface PublicUserProfile {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  roles?: UserRole[];
  opd: string;
  bio: string;
  avatarPath: string; // "" or "/api/avatar/<filename>"
  hasPin: boolean;
  createdAt: string;
  updatedAt: string;
}

export type SlideFormat = "4:5" | "9:16";
export type ContentCategory = "A" | "B" | "C" | "D" | "E" | "F" | "G";
export type ProjectKind = "carousel" | "reels" | "poster" | "custom";
export type BriefAccent = "red" | "yellow" | "mint" | "orange" | "green";

export interface BriefSection {
  id: string;
  label: string;
  title: string;
  accent: BriefAccent;
  html: string;
  durationSec?: number;
}

export interface BriefDocument {
  kind: ProjectKind;
  category: ContentCategory;
  summary?: string;
  sections: BriefSection[];
  hashtags?: string[];
  waBrief?: string;
  updatedAt?: string;
}

export interface ArchivePost {
  code: string;
  date: string;
  mediaType: "reel" | "carousel" | "photo" | string;
  title: string;
  caption: string;
  likes: number;
  comments: number;
  plays: number | null;
  thumb: string;
  full: string;
  permalink: string;
  source: "archive" | "live";
}

export interface LiveIgPayload {
  ok: boolean;
  source: "live" | "fallback";
  account: string;
  followers: number;
  mediaCount: number;
  fetchedAt: string;
  warning?: string;
  posts: ArchivePost[];
}

export interface ComplianceCheck {
  key: string;
  label: string;
  status: "lolos" | "revisi" | "tahan";
  note: string;
}

export interface CarouselSlide {
  index: number;
  eyebrow: string;
  headline: string;
  subheadline: string;
  body: string;
  footer: string;
  tone: "red" | "cream" | "mint" | "yellow" | "dark";
  wordCount: number;
}

export interface BriefGenerationResult {
  source: "ai" | "offline";
  model: string;
  overallStatus: "LOLOS" | "PERLU REVISI RINGAN" | "TAHAN — ESKALASI ATASAN";
  score: number;
  checks: ComplianceCheck[];
  slides: CarouselSlide[];
  caption: string;
  hashtags: string[];
  waBrief: string;
  contentType: ContentCategory;
  format: SlideFormat;
}

export interface DraftAuditFinding {
  number: string;
  title: string;
  detail: string;
  severity: "pass" | "warn" | "hold";
}

export interface DraftAuditResult {
  source: "ai" | "offline";
  model: string;
  score: number;
  statusLabel: "Layak Tayang" | "Perlu Revisi" | "Tahan";
  safeZoneStatus: string;
  colorMatchPct: number;
  contrastRatio: string;
  wordCount: number;
  maxWords: number;
  findings: DraftAuditFinding[];
  waRevision: string;
  format: SlideFormat;
}

export interface IdeaTestResult {
  source: "ai" | "offline";
  model: string;
  score: number;
  verdict: "LAYAK GAS" | "PERLU DIPERTAJAM" | "KURANG MASUK";
  reason: string;
  recommendedFormat: string;
  hooks: Array<{ title: string; copy: string; tone: "mint" | "yellow" }>;
  similarPosts: ArchivePost[];
  isPolitical?: boolean;
}

export interface RadarIssue {
  id: string;
  date: string;
  title: string;
  source: string;
  category: "Lalu Lintas" | "Cuaca & 112" | "Adminduk" | "Agenda Kota" | "Politik";
  neutrality: "aman" | "disaring";
  summary: string;
  link: string;
}

export interface ReviewCommentReply {
  id: string;
  author: string;
  authorId?: string;
  authorAvatar?: string;
  authorRole?: string;
  text: string;
  createdAt: string;
}

export interface ReviewComment {
  id: string;
  slideNumber: number;
  author: string;
  authorId?: string;
  authorAvatar?: string;
  authorRole?: string;
  text: string;
  createdAt: string;
  status: "terbuka" | "selesai";
  replies?: ReviewCommentReply[];
}

export interface ReviewMediaAsset {
  id: string;
  kind: "image" | "video";
  url: string;
  previewUrl?: string;
  previewSizeBytes?: number;
  filename: string;
  mime: string;
  sizeBytes: number;
  order: number;
  uploadedBy?: string;
  uploadedAt: string;
}

export interface ReviewVersion {
  version: number;
  label: string;
  createdAt: string;
  note: string;
  slides: CarouselSlide[];
  media?: ReviewMediaAsset[];
}

export interface MoodboardItem {
  id: string;
  kind: "image" | "link" | "palette" | "note" | "pdf";
  title: string;
  url?: string;
  hex?: string;
  note?: string;
  createdById?: string;
  createdBy: string;
  createdByAvatar?: string;
  createdAt: string;
}

export interface StoryboardScene {
  id: string;
  order: number;
  title: string;
  durationSec: number;
  visual: string;
  onScreenText?: string;
  voiceover?: string;
  frameUrl?: string;
  kind?: "scene" | "pdf";
  sceneNumber?: number;
  shotNumber?: number;
  shotSize?: string;
  movement?: string;
  gear?: string;
  location?: string;
  extInt?: "EXT" | "INT";
  sound?: boolean;
  preferred?: boolean;
  status: "draft" | "siap" | "revisi";
  createdById?: string;
  createdBy: string;
  createdByAvatar?: string;
  createdAt: string;
}

export interface ReviewProject {
  id: string;
  code: string;
  title: string;
  format: SlideFormat;
  formatLabel: string;
  projectKind?: ProjectKind;
  pic: string;
  picId?: string;
  collaborators: string[];
  opd: string;
  score: number;
  status: "menunggu" | "revisi" | "acc";
  currentVersion: number;
  updatedAt: string;
  dueDate: string;
  approvedBy?: string;
  approvedById?: string;
  approvedByAvatar?: string;
  approvedAt?: string;
  designApp?: string;
  designLink?: string;
  designNotes?: string;
  previewImage?: string;
  caption: string;
  teamRoles?: Array<{
    userId?: string;
    name: string;
    role: string;
  }>;
  briefDoc?: BriefDocument;
  versions: ReviewVersion[];
  comments: ReviewComment[];
  moodboard?: MoodboardItem[];
  storyboard?: StoryboardScene[];
}

export interface StudioSettings {
  forbiddenWords: string[];
  preferredAiMode: "auto" | "offline";
  defaultPic: string;
  defaultOpd: string;
}

export interface StudioStore {
  projects: ReviewProject[];
  settings: StudioSettings;
}

export interface StudioUiCommand {
  id: string;
  action: "navigate" | "open_settings" | "close_settings" | "seed_brief" | "sync_feed";
  target?: StudioModule;
  payload?: string;
  createdAt: string;
}

export type ChatTraceNodeType = "reasoning" | "data" | "tool" | "action";

export type ChatTraceLinkKind = "web" | "ig" | "project" | "collection" | "data";

export interface ChatTraceLink {
  title: string;
  url: string;
  source?: string;
  kind?: ChatTraceLinkKind;
  meta?: string;
  thumb?: string;
}

export interface ChatTraceNode {
  id: string;
  type: ChatTraceNodeType;
  label: string;
  detail?: string;
  engine?: string;
  links?: ChatTraceLink[];
  lines?: string[];
  status: "running" | "done" | "error";
  durationMs?: number;
}

export interface ChatSessionSummary {
  id: string;
  profileId: string;
  title: string;
  model: string;
  activeProjectId?: string | null;
  tokenEstimate: number;
  compactSummary: string;
  messageCount: number;
  updatedAt: string;
  createdAt: string;
}

export interface ChatSessionDetail extends ChatSessionSummary {
  messages: ChatMessage[];
}

export interface ChatAttachment {
  id: string;
  name: string;
  mime: string;
  sizeBytes: number;
  kind: "image" | "text" | "pdf" | "file";
  url: string; // /api/ai/attachments/<filename>
  excerpt?: string;
}

export interface ChatReferencedPost {
  code: string;
  source: "surabaya" | "koleksi" | "tren_ig";
  title: string;
  thumb: string;
  mediaType: "reel" | "carousel" | "photo";
  permalink: string;
  likes: number;
  comments: number;
  accountLabel?: string;
}

export interface ChatQuestionOption {
  label: string;
  description?: string;
}

export interface ChatQuestionItem {
  id: string;
  header: string;
  question: string;
  options: ChatQuestionOption[];
  multiple?: boolean;
}

export interface ChatQuestionAnswer {
  id: string;
  header: string;
  question: string;
  answers: string[];
  skipped?: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  tool?: string;
  attachments?: ChatAttachment[];
  referencedPosts?: ChatReferencedPost[];
  actions?: Array<{
    type: StudioUiCommand["action"];
    target?: StudioModule;
    payload?: string;
    label: string;
  }>;
  questions?: ChatQuestionItem[];
  questionAnswers?: ChatQuestionAnswer[];
  questionStatus?: "answered" | "skipped";
  hiddenFromBubble?: boolean;
  trace?: ChatTraceNode[];
  model?: string;
  createdAt: string;
}

export interface FeedAnalytics {
  totalPosts: number;
  livePostsCount: number;
  archivePostsCount: number;
  totalLikes: number;
  totalComments: number;
  avgLikes: number;
  avgComments: number;
  avgInteraction: number;
  avgEngagementRatePct: number | null;
  bestFormat: string;
  byFormat: Array<{
    format: "reel" | "carousel" | "photo";
    label: string;
    count: number;
    avgLikes: number;
    avgComments: number;
    avgInteraction: number;
  }>;
  byMonth: Array<{
    month: string;
    count: number;
    likes: number;
    comments: number;
    avgInteraction: number;
  }>;
  byDayOfWeek: Array<{
    day: string;
    count: number;
    avgInteraction: number;
  }>;
  topPosts: ArchivePost[];
}

export interface MonthSyncStatus {
  month: string; // YYYY-MM
  postCount: number;
  complete: boolean;
  syncedAt: string;
}

export interface FeedSyncPayload {
  ok: boolean;
  source: "live" | "cache" | "archive";
  storage?: "sqlite";
  account: string;
  followers: number;
  mediaCount: number;
  fetchedAt: string;
  pagesFetched: number;
  hasMore: boolean;
  warning?: string;
  usagePct?: number;
  monthStatuses?: MonthSyncStatus[];
  posts: ArchivePost[];
  analytics: FeedAnalytics;
}
