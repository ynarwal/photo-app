import { chaptersOf, type BookPhoto, type Stretch } from "./chapters";

export type Page =
  | { kind: "full"; photo: BookPhoto }
  | { kind: "pair"; photos: BookPhoto[] }
  | { kind: "feature"; photos: BookPhoto[] }
  | { kind: "strip"; photos: BookPhoto[] }
  | { kind: "angles"; photos: BookPhoto[]; guests: number };

export type Chapter = { title: string; photos: number; guests: number; minutes: number; pages: Page[] };
export type Book = { cover: BookPhoto; chapters: Chapter[]; favourites: BookPhoto[]; people: BookPhoto[]; used: number; photos: number };

export const PHOTOS_FOR_A_BOOK = 8;
const CHAPTER_PHOTOS_MAX = 14;
const FAVOURITES = 5;
const PHOTOS_FOR_FAVOURITES = 16;
const STRIP_MS = 20_000;
const STRIP_PHOTOS = 4;
const ANGLES_MS = 60_000;
const ANGLES_PHOTOS = 4;

export function score(photo: BookPhoto): number {
  return (photo.isStarred ? 4 : 0) + photo.likes * 2 + photo.comments;
}

function isWide(photo: BookPhoto): boolean {
  return photo.width !== null && photo.height !== null && photo.width > photo.height;
}

function best(photos: BookPhoto[], count: number): BookPhoto[] {
  return [...photos].sort((a, b) => score(b) - score(a)).slice(0, count);
}

function guestsIn(photos: BookPhoto[]): number {
  return new Set(photos.map((photo) => photo.guest)).size;
}

function byGuest(photos: BookPhoto[]): BookPhoto[][] {
  const groups = new Map<string, BookPhoto[]>();
  for (const photo of photos) {
    const group = groups.get(photo.guest);
    if (group) group.push(photo);
    else groups.set(photo.guest, [photo]);
  }
  return [...groups.values()];
}

function runsWithin(photos: BookPhoto[], ms: number): BookPhoto[][] {
  const runs: BookPhoto[][] = [];
  for (const photo of photos) {
    const run = runs.at(-1);
    const start = run?.[0]?.takenAt ?? null;
    if (run && start !== null && photo.takenAt !== null && photo.takenAt - start <= ms) run.push(photo);
    else runs.push([photo]);
  }
  return runs;
}

// The same minute seen by at least three people: one photo from each.
export function sameMoment(photos: BookPhoto[]): { photos: BookPhoto[]; guests: number } | null {
  const moments = runsWithin(photos, ANGLES_MS).map((run) => [...new Map(best(run, run.length).reverse().map((photo) => [photo.guest, photo])).values()]);
  const widest = [...moments].sort((a, b) => b.length - a.length)[0];
  return widest && widest.length >= 3 ? { photos: best(widest, ANGLES_PHOTOS), guests: widest.length } : null;
}

// One person taking at least three photos in a row within seconds, like a photo booth.
export function burst(photos: BookPhoto[]): BookPhoto[] | null {
  const runs = byGuest(photos).flatMap((group) => runsWithin(group, STRIP_MS));
  const longest = [...runs].sort((a, b) => b.length - a.length)[0];
  return longest && longest.length >= 3 ? longest.slice(0, STRIP_PHOTOS) : null;
}

// The photos a chapter keeps: the best of each even slice of it, so one busy minute can't fill the chapter.
export function pickEvenly(photos: BookPhoto[], count: number): BookPhoto[] {
  if (photos.length <= count) return photos;
  return Array.from({ length: count }, (_, i) => photos.slice(Math.floor((i * photos.length) / count), Math.floor(((i + 1) * photos.length) / count))).flatMap((slice) => best(slice, 1));
}

function pagesOf(photos: BookPhoto[]): Page[] {
  const pages: Page[] = [];
  let rest = photos;
  while (rest.length > 0) {
    const [first, second] = rest;
    const isPairOfTall = first !== undefined && second !== undefined && !isWide(first) && !isWide(second);
    const wantsFeature = rest.length >= 3 && pages.at(-1)?.kind !== "feature";
    if (wantsFeature) pages.push({ kind: "feature", photos: rest.slice(0, 3) });
    else if (isPairOfTall) pages.push({ kind: "pair", photos: rest.slice(0, 2) });
    else if (first) pages.push({ kind: "full", photo: first });
    rest = rest.slice(wantsFeature ? 3 : isPairOfTall ? 2 : 1);
  }
  return pages;
}

function chapterOf({ title, photos }: Stretch): Chapter {
  const angles = sameMoment(photos);
  const strip = burst(photos.filter((photo) => !angles?.photos.includes(photo)));
  const special = new Set([...(angles?.photos ?? []), ...(strip ?? [])]);
  const kept = pickEvenly(photos.filter((photo) => !special.has(photo)), CHAPTER_PHOTOS_MAX - special.size);
  const pages = pagesOf(kept);
  if (angles) pages.splice(Math.ceil(pages.length / 2), 0, { kind: "angles", ...angles });
  if (strip) pages.push({ kind: "strip", photos: strip });
  const times = photos.flatMap((photo) => photo.takenAt ?? []);
  const minutes = times.length > 0 ? Math.round((Math.max(...times) - Math.min(...times)) / 60_000) : 0;
  return { title, photos: photos.length, guests: guestsIn(photos), minutes, pages };
}

export function photosOn(page: Page): BookPhoto[] {
  return page.kind === "full" ? [page.photo] : page.photos;
}

// The album the app makes from an event's photos, or null while there are too few. `photos` come oldest first.
export function composeBook(photos: BookPhoto[], coverId: string | null): Book | null {
  if (photos.length < PHOTOS_FOR_A_BOOK) return null;
  const [bestWide] = best(photos.filter(isWide), 1);
  const cover = photos.find((photo) => photo.id === coverId) ?? bestWide ?? best(photos, 1)[0];
  if (!cover) return null;
  const loved = best(photos.filter((photo) => photo !== cover && photo.likes + photo.comments > 0), FAVOURITES);
  const favourites = loved.length >= 3 && photos.length >= PHOTOS_FOR_FAVOURITES ? loved : [];
  const chapters = chaptersOf(photos.filter((photo) => photo !== cover && !favourites.includes(photo))).map(chapterOf);
  const people = byGuest(photos).flatMap((group) => best(group, 1));
  const shown = new Set([cover, ...chapters.flatMap((chapter) => chapter.pages.flatMap(photosOn)), ...favourites, ...people]);
  return { cover, chapters, favourites, people, used: shown.size, photos: photos.length };
}
