export type Reel = {
  id: string;
  // Where the feed pages from: the clip's time and row. Empty for a clip opened from its tile, before the feed has answered.
  point: string;
  name: string;
  at: number;
  ms: number;
  width: number | null;
  height: number | null;
  bytes: number | null;
  saveName: string;
  likes: number;
  comments: number;
  liked: boolean;
  mine: boolean;
  pending: boolean;
  reported: boolean;
};

// The loaded clips are a run in the middle of all of them. `start` is the place of the first loaded one, newest at 0.
export type ReelList = { start: number; reels: readonly Reel[]; total: number };
export type ReelPage = { reels: Reel[]; before: number; total: number };
export type PageRequest = { kind: "older" | "newer"; than: string };

const LOAD_WHEN_WITHIN = 5;
const MOUNTED_EACH_SIDE = 3;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

function parseReel(value: unknown): Reel | null {
  if (!isRecord(value)) return null;
  const { id, point, name, at, ms, saveName, likes, comments } = value;
  const hasWords = typeof id === "string" && typeof point === "string" && typeof name === "string" && typeof saveName === "string";
  const hasNumbers = typeof at === "number" && typeof ms === "number" && typeof likes === "number" && typeof comments === "number";
  if (!hasWords || !hasNumbers) return null;
  return {
    id, point, name, at, ms, saveName, likes, comments,
    width: numberOrNull(value.width),
    height: numberOrNull(value.height),
    bytes: numberOrNull(value.bytes),
    liked: value.liked === true,
    mine: value.mine === true,
    pending: value.pending === true,
    reported: false,
  };
}

export function parseReelPage(value: unknown): ReelPage | null {
  if (!isRecord(value) || !Array.isArray(value.reels)) return null;
  const { before, total } = value;
  if (typeof before !== "number" || typeof total !== "number") return null;
  return { reels: value.reels.flatMap((reel) => parseReel(reel) ?? []), before, total };
}

export function onlyReel(reel: Reel): ReelList {
  return { start: 0, reels: [reel], total: 1 };
}

export function listOf({ reels, before, total }: ReelPage): ReelList {
  return { start: before, reels, total };
}

export function reelAt(list: ReelList, place: number): Reel | null {
  return list.reels[place - list.start] ?? null;
}

export function placeOf(list: ReelList, id: string): number | null {
  const index = list.reels.findIndex((reel) => reel.id === id);
  return index === -1 ? null : list.start + index;
}

function unknownTo(list: ReelList, page: ReelPage): Reel[] {
  const known = new Set(list.reels.map((reel) => reel.id));
  return page.reels.filter((reel) => !known.has(reel.id));
}

// Clips added or deleted since the last page change how many are left, so the ends come from the newest page.
export function withPage(list: ReelList, page: ReelPage, kind: PageRequest["kind"]): ReelList {
  const fresh = unknownTo(list, page);
  if (kind === "newer") {
    const loadedOlder = list.start + list.reels.length;
    return { start: page.before, reels: [...fresh, ...list.reels], total: page.before + fresh.length + list.reels.length + (list.total - loadedOlder) };
  }
  const reels = [...list.reels, ...fresh];
  const leftAfterPage = page.total - page.before - page.reels.length;
  return { start: list.start, reels, total: list.start + reels.length + leftAfterPage };
}

export function withoutReel(list: ReelList, id: string): ReelList {
  const reels = list.reels.filter((reel) => reel.id !== id);
  return { ...list, reels, total: list.total - (list.reels.length - reels.length) };
}

export function withChanges(list: ReelList, id: string, changes: Partial<Pick<Reel, "likes" | "liked" | "comments" | "reported">>): ReelList {
  return { ...list, reels: list.reels.map((reel) => (reel.id === id ? { ...reel, ...changes } : reel)) };
}

export function pageToLoad(list: ReelList, place: number): PageRequest | null {
  const oldest = list.reels.at(-1);
  const newest = list.reels[0];
  if (!oldest || !newest) return null;
  const end = list.start + list.reels.length;
  const isNearEnd = end - 1 - place < LOAD_WHEN_WITHIN;
  if (isNearEnd && end < list.total && oldest.point !== "") return { kind: "older", than: oldest.point };
  const isNearStart = place - list.start < LOAD_WHEN_WITHIN;
  if (isNearStart && list.start > 0 && newest.point !== "") return { kind: "newer", than: newest.point };
  return null;
}

// Only the slides around the one on screen are in the page, however many clips there are.
export function mountedPlaces(list: ReelList, place: number): number[] {
  const from = Math.max(list.start, place - MOUNTED_EACH_SIDE);
  const to = Math.min(list.start + list.reels.length - 1, place + MOUNTED_EACH_SIDE);
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);
}
