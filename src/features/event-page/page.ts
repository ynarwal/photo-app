import type { Child } from "hono/jsx";
import type { EventRow, Reactions } from "../../core/event";
import type { EventPageParts } from "../../core/feature";

export const SORTS = ["newest", "oldest", "liked"] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_LABELS: Record<Sort, string> = { newest: "Newest", oldest: "Oldest", liked: "Most liked" };

export function sortsFor(reactions: Reactions): Sort[] {
  return SORTS.filter((sort) => sort !== "liked" || reactions.likes);
}

export function parseSort(value: string | null, reactions: Reactions): Sort {
  return sortsFor(reactions).find((sort) => sort === value) ?? "newest";
}

export function nameHint({ likes, comments }: Reactions): string {
  if (likes && comments) return "Your name shows next to your photos, likes and comments.";
  if (likes) return "Your name shows next to your photos and likes.";
  if (comments) return "Your name shows next to your photos and comments.";
  return "Your name shows next to your photos.";
}

export type PhotoRow = { pending: number; id: string; seq?: number; guest_name: string; created_at: number; taken_at?: number | null; content_type?: string; album_id: number | null; likes: number; comments: number; liked: number; mine: number; starred: number; width?: number | null; height?: number | null; duration_ms?: number | null; original_bytes?: number | null };

export const PAGE_SIZE = 120;
export const PAGE_SIZE_MAX = 600;

export type PageRow = PhotoRow;
export type PageMeta = { total: number; highlights: number; clips: number };
export type AlbumRow = { id: number; name: string };

// The tab whose photos the grid holds: an album's id, Highlights, or null for every photo.
export type Tab = number | "starred" | null;

// The sort key of the last photo a guest was shown; the next page starts after it.
export type Cursor = { createdAt: number; seq: number; likes: number };

// Who is looking at the photos. `seesEveryone` is true for the host, and for guests once the photos are revealed.
export type Viewer = { guestId: string; name: string; seesEveryone: boolean };

// Which photos the viewer asked for. An empty `by` means every guest's.
export type GridView = { sort: Sort; by: string; mine: boolean; tab: Tab };

export type PageProps = {
  event: EventRow;
  name: string;
  isHost: boolean;
  isPreview: boolean;
  sort: Sort;
  by: string;
  mine: boolean;
  photos: PhotoRow[];
  albums: AlbumRow[];
  uploaders: { name: string; count: number }[];
  eventDate: string;
  welcome: { note: string | null; signature: string | null; cover: string | null };
  viewOnly: boolean;
  // For a guest until the event starts, else null: whether it still has room to try it out, and when it starts.
  beforeStart: { stage: "trying" | "waiting"; words: string } | null;
  sendsDirect: boolean;
  takesClips: boolean;
  asksForLocation: boolean;
  reactions: Reactions;
  shareable: boolean;
  offersNewEvent: boolean;
  offersDigest: boolean;
  offersHomeScreen: boolean;
  hasHiddenPhotos: boolean;
  hasPendingOthers: boolean;
  download: { n: number; bytes: number; clips: number };
  logo: Child;
  tabsAfterMine: Child[];
  tabs: Child[];
  strips: Child[];
  settingsInYourName: Child[];
  sections: Child[];
  sheetsAfterYourName: Child[];
  total: number;
  clips: number;
  ownCount: number;
  hasHighlights: boolean;
  cursor: string;
};

export type PartsCss = { beforeStylesheet: string; afterStylesheet: string };

export function partsCss(parts: EventPageParts[]): PartsCss {
  return {
    beforeStylesheet: parts.map((part) => part.cssBeforeStylesheet ?? "").join(""),
    afterStylesheet: parts.map((part) => part.cssAfterStylesheet ?? "").join(""),
  };
}

export function parseTab(params: URLSearchParams): Tab {
  if (params.get("starred") === "1") return "starred";
  const album = params.get("album");
  const isId = album !== null && /^[0-9]{1,15}$/.test(album);
  return isId ? Number(album) : null;
}

export function parseCursor(value: string | null): Cursor | null {
  const parts = (value ?? "").split(",").map(Number);
  const isValid = parts.length === 3 && parts.every((n) => Number.isSafeInteger(n));
  if (!isValid) return null;
  return { createdAt: parts[0]!, seq: parts[1]!, likes: parts[2]! };
}

export function parseLimit(value: string | null): number {
  const n = Number(value);
  const isValid = Number.isInteger(n) && n >= 1;
  return isValid ? Math.min(n, PAGE_SIZE_MAX) : PAGE_SIZE;
}

export function nextCursor(sort: Sort, rows: PageRow[], limit: number): string {
  const last = rows[rows.length - 1];
  if (!last || rows.length < limit) return "";
  return [last.created_at, last.seq ?? 0, sort === "liked" ? last.likes : 0].join(",");
}
