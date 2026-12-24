export type BookPhoto = { id: string; guest: string; takenAt: number | null; likes: number; comments: number; isStarred: boolean; width: number | null; height: number | null };
// Every photo the viewer sees on the grid. The book leaves out their own that still wait for the host.
export type SeenPhoto = BookPhoto & { addedAt: number; albumId: number | null; isApproved: boolean };
export type Stretch = { title: string; photos: BookPhoto[] };

const PAUSE_MS = 40 * 60_000;
const NIGHT_MS = 6 * 60 * 60_000;
const CHAPTERS_MAX = 7;
const CHAPTER_PHOTOS_MIN = 3;
const MIDDLES = ["Getting going", "Into it", "And then", "Later on", "Later still"];
const DAYS = ["The first day", "The second day", "The third day", "The fourth day", "The fifth day", "The sixth day", "The seventh day"];

type Gap = { at: number; ms: number };

function gapsBetween(photos: BookPhoto[]): Gap[] {
  return photos.slice(1).map((photo, i) => ({ at: i + 1, ms: (photo.takenAt ?? 0) - (photos[i]?.takenAt ?? 0) }));
}

function splitAt(photos: BookPhoto[], gaps: Gap[]): BookPhoto[][] {
  const cuts = [0, ...gaps.map((gap) => gap.at).sort((a, b) => a - b), photos.length];
  return cuts.slice(1).map((end, i) => photos.slice(cuts[i], end));
}

// Cuts where the day paused longest first, and never leaves a chapter too thin to fill a page.
function stretchesOf(photos: BookPhoto[], pauseMs: number): BookPhoto[][] {
  const kept: Gap[] = [];
  const pauses = gapsBetween(photos).filter((gap) => gap.ms >= pauseMs);
  for (const gap of pauses.sort((a, b) => b.ms - a.ms)) {
    const isThin = splitAt(photos, [...kept, gap]).some((stretch) => stretch.length < CHAPTER_PHOTOS_MIN);
    if (!isThin && kept.length < CHAPTERS_MAX - 1) kept.push(gap);
  }
  return splitAt(photos, kept);
}

function perMinute(photos: BookPhoto[]): number {
  const minutes = ((photos.at(-1)?.takenAt ?? 0) - (photos[0]?.takenAt ?? 0)) / 60_000;
  return photos.length / Math.max(minutes, 10);
}

// Names say where a stretch falls and how busy it was, never a clock time: cameras don't all record their time zone.
function titlesFor(stretches: BookPhoto[][], areDays: boolean): string[] {
  if (areDays) return stretches.map((_, i) => DAYS[i] ?? "The last day");
  if (stretches.length === 1) return ["How it went"];
  const middles = stretches.slice(1, -1);
  const busiest = middles.length > 0 ? middles.map(perMinute).indexOf(Math.max(...middles.map(perMinute))) : -1;
  const names = MIDDLES.values();
  return ["How it began", ...middles.map((_, i) => (i === busiest ? "In full swing" : (names.next().value ?? "Later still"))), "The last of it"];
}

export function chaptersOf(photos: BookPhoto[]): Stretch[] {
  const timed = [...photos.filter((photo) => photo.takenAt !== null)].sort((a, b) => (a.takenAt ?? 0) - (b.takenAt ?? 0));
  const untimed = photos.filter((photo) => photo.takenAt === null);
  if (timed.length < CHAPTER_PHOTOS_MIN) return [{ title: "How it went", photos }];
  const days = stretchesOf(timed, NIGHT_MS);
  const areDays = days.length > 1;
  const stretches = areDays ? days : stretchesOf(timed, PAUSE_MS);
  const titles = titlesFor(stretches, areDays);
  const chapters = stretches.map((stretch, i) => ({ title: titles[i] ?? "Later still", photos: stretch }));
  return untimed.length > 0 ? [...chapters, { title: "Also from everyone", photos: untimed }] : chapters;
}
