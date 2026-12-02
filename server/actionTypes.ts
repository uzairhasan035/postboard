// Shared shapes for the PostBoard API. These mirror the response types of
// the Muse original's server actions exactly, so the copied client code
// type-checks unchanged.

export type Platform =
  | "youtube"
  | "instagram"
  | "tiktok"
  | "facebook"
  | "threads"
  | "x"
  | "linkedin";

export type PostStatus =
  | "draft"
  | "queued"
  | "scheduled"
  | "publishing"
  | "published"
  | "partial"
  | "failed";

export type TargetStatus =
  | "pending"
  | "publishing"
  | "published"
  | "failed"
  | "skipped";

export interface Profile {
  id: number;
  email: string;
  googleName: string;
  displayName: string;
  avatarUrl: string | null;
  googleAvatarUrl: string | null;
  hasCustomAvatar: boolean;
  /** The account's IANA timezone — default for new channels. */
  timezone: string;
  createdAt: string;
  lastLoginAt: string;
}

export interface Group {
  id: number;
  name: string;
  createdAt: string;
}

export interface ScheduleDay {
  day: number;
  enabled: boolean;
  times: string[];
}

export interface ChannelSchedule {
  timezone: string;
  goalPerWeek: number | null;
  days: ScheduleDay[];
}

export interface Channel {
  id: number;
  platform: Platform;
  handle: string;
  displayName: string;
  groupId: number | null;
  avatarBlobUrl: string | null;
  connected: boolean;
  connectionNote: string | null;
  /** True only when this channel was connected through the platform's
   * real OAuth sign-in and PostBoard holds its token. */
  oauthConnected: boolean;
  /** When the stored sign-in last verified against the platform. */
  lastVerifiedAt: string | null;
  /** The platform-side account id from the real sign-in, when known. */
  platformAccountId: string | null;
  schedule: ChannelSchedule;
  createdAt: string;
}

export interface PlatformApp {
  platform: Platform;
  label: string;
  clientId: string | null;
  hasSecret: boolean;
  configured: boolean;
}

export interface RefreshResult {
  status: "verified" | "expired" | "no_connection" | "error";
  message: string;
  checkedAt: string;
}

export interface PostTarget {
  id: number;
  channelId: number;
  platform: Platform;
  handle: string;
  status: TargetStatus;
  externalUrl: string | null;
  views: number | null;
  note: string | null;
  error: string | null;
  publishedAt: string | null;
}

export interface Post {
  id: number;
  title: string;
  content: string;
  platformCaptions: string;
  hashtags: string;
  mediaUrl: string;
  mediaBlobUrl: string | null;
  /** The stored blob key, so the client can re-attach the same file when
   * a sent post is edited as a copy (a re-post) instead of re-uploading. */
  mediaBlobKey: string | null;
  mediaMime: string | null;
  mediaName: string | null;
  /** Custom YouTube thumbnail, when one was attached in the composer:
   * the Blob URL plus the file's type and name. Null when none. */
  thumbnailBlobUrl: string | null;
  thumbnailBlobKey: string | null;
  thumbnailMime: string | null;
  thumbnailName: string | null;
  linkUrl: string;
  firstComment: string;
  libraryItemId: number | null;
  status: PostStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  targets: PostTarget[];
}

export interface LibraryItem {
  id: number;
  title: string;
  mediaUrl: string;
  mediaBlobKey: string | null;
  mediaBlobUrl: string | null;
  mediaMime: string | null;
  mediaName: string | null;
  source: string;
  durationLabel: string;
  createdAt: string;
}

export interface Dashboard {
  needsAuth: boolean;
  profile: Profile | null;
  groups: Group[];
  channels: Channel[];
  posts: Post[];
  library: LibraryItem[];
  stats: {
    channelsConnected: number;
    channelsTotal: number;
    queued: number;
    scheduled: number;
    drafts: number;
    published: number;
    failed: number;
  };
}

export interface Ok {
  ok: true;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Call<Res> = (args: any) => Promise<Res>;

/** The full action surface, same names and responses as the Muse actions. */
export interface Actions {
  getAuthConfig: Call<{ googleClientId: string | null }>;
  setGoogleClientId: Call<Ok>;
  signInWithGoogle: Call<{ token: string; profile: Profile }>;
  getSession: Call<{ profile: Profile | null }>;
  logout: Call<Ok>;
  updateProfile: Call<{ profile: Profile }>;
  setAccountTimezone: Call<{ profile: Profile }>;
  getDashboard: Call<Dashboard>;
  createGroup: Call<{ group: Group }>;
  renameGroup: Call<Ok>;
  deleteGroup: Call<Ok>;
  addChannel: Call<{ channel: Channel }>;
  setChannelGroup: Call<Ok>;
  setChannelAvatar: Call<Ok>;
  setChannelConnected: Call<Ok>;
  disconnectChannel: Call<Ok>;
  getPlatformApps: Call<{ apps: PlatformApp[] }>;
  savePlatformApp: Call<Ok>;
  removePlatformApp: Call<Ok>;
  startChannelOAuth: Call<{ authorizeUrl: string; platform: Platform }>;
  completeChannelOAuth: Call<{ channel: Channel; platform: Platform }>;
  refreshChannelConnection: Call<RefreshResult>;
  requestChannelConnection: Call<Ok>;
  recordChannelConnection: Call<Ok>;
  updateChannelSchedule: Call<Ok>;
  updateChannel: Call<Ok>;
  removeChannel: Call<Ok>;
  uploadMedia: Call<{ blobKey: string; url: string | null }>;
  requestBlobUpload: Call<{ pathname: string; token: string }>;
  addLibraryItem: Call<{ item: LibraryItem }>;
  attachLibraryMedia: Call<{ item: LibraryItem }>;
  removeLibraryItem: Call<Ok>;
  createPost: Call<{ id: number }>;
  updatePost: Call<Ok>;
  deletePost: Call<Ok>;
  publishPost: Call<Ok>;
  setTargetNote: Call<Ok>;
  addPostTag: Call<Ok>;
  deleteAccount: Call<Ok>;
  suggestCaption: Call<{ caption: string; hashtags: string }>;
  recordPublishResult: Call<Ok>;
}
