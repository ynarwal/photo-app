// What a visitor adds to the sample event. It lives here, in the page's memory, and is gone when the page goes.
import { downloadName } from "../../../core/photos";

export type OwnPhoto = {
  id: string;
  album: string;
  addedAt: number;
  width: number;
  height: number;
  saveName: string;
  hash: string;
  original: Blob;
  // Addresses inside this page, for its images.
  addresses: { thumb: string; display: string; original: string };
};
export type NewPhoto = Omit<OwnPhoto, "id" | "saveName">;
export type Comment = { id: number | string; guest_name: string; body: string; created_at?: number };
export type View = { sort: string; by: string; album: string; isHighlights: boolean };
type Counts = { likes: number; comments: number };
type OwnComment = { id: string; body: string; created_at: number };

export function viewOf(params: URLSearchParams): View {
  return {
    sort: params.get("sort") ?? "newest",
    by: params.get("by") ?? "",
    album: params.get("album") ?? "",
    isHighlights: params.get("starred") === "1",
  };
}

// The order of the visitor's photos, given newest first, among the sample's, which come in the order asked for.
export function orderTiles<T extends { likes: number }>(sort: string, own: T[], sample: T[]): T[] {
  if (sort === "oldest") return [...sample, ...[...own].reverse()];
  const newestFirst = [...own, ...sample];
  return sort === "liked" ? newestFirst.sort((a, b) => b.likes - a.likes) : newestFirst;
}

export function createSampleEvent({ eventName, guest, commentMax }: { eventName: string; guest: string; commentMax: number }) {
  let name = guest;
  let photos: OwnPhoto[] = [];
  let commentsPosted = 0;
  const sampleCounts = new Map<string, Counts>();
  const liked = new Set<string>();
  const comments = new Map<string, OwnComment[]>();

  const isKnown = (id: string) => sampleCounts.has(id) || photos.some((photo) => photo.id === id);
  const likes = (id: string) => (sampleCounts.get(id)?.likes ?? 0) + (liked.has(id) ? 1 : 0);

  return {
    guest: () => name,
    rename(newName: string): void {
      name = newName;
    },
    // What the server says about a sample photo, before anything the visitor did.
    learn(id: string, counts: Counts): void {
      sampleCounts.set(id, counts);
    },
    isKnown,
    photo: (id: string) => photos.find((photo) => photo.id === id),
    // The same file twice is one photo, as in a real event.
    add(photo: NewPhoto): OwnPhoto {
      const same = photos.find(({ hash }) => hash === photo.hash);
      if (same) return same;
      const id = crypto.randomUUID();
      const added = { ...photo, id, saveName: downloadName(eventName, id, photo.original.type) };
      photos = [added, ...photos];
      return added;
    },
    withHash: (hash: string) => photos.find((photo) => photo.hash === hash),
    // Only the visitor's own photos can go. Returns the ones that did.
    remove(ids: string[]): OwnPhoto[] {
      const removed = photos.filter((photo) => ids.includes(photo.id));
      photos = photos.filter((photo) => !removed.includes(photo));
      for (const { id } of removed) {
        liked.delete(id);
        comments.delete(id);
      }
      return removed;
    },
    inView: ({ by, album, isHighlights }: View) =>
      photos.filter((photo) => !isHighlights && (by === "" || by === name) && (album === "" || album === photo.album)),
    setLiked(id: string, isLiked: boolean): number | null {
      if (!isKnown(id)) return null;
      if (isLiked) liked.add(id);
      else liked.delete(id);
      return likes(id);
    },
    isLiked: (id: string) => liked.has(id),
    likes,
    likers: (id: string, others: string[]) => (liked.has(id) ? [...others, name] : others),
    comment(id: string, text: string, now: number): Comment | null {
      const body = text.trim();
      const fits = body !== "" && body.length <= commentMax;
      if (!fits || !isKnown(id)) return null;
      const posted = { id: `own-${++commentsPosted}`, body, created_at: now };
      comments.set(id, [...(comments.get(id) ?? []), posted]);
      return { ...posted, guest_name: name };
    },
    commentsOn: (id: string, others: Comment[]): Comment[] => [...others, ...(comments.get(id) ?? []).map((own) => ({ ...own, guest_name: name }))],
    commentCount: (id: string) => (sampleCounts.get(id)?.comments ?? 0) + (comments.get(id)?.length ?? 0),
  };
}

export type SampleEvent = ReturnType<typeof createSampleEvent>;
