import type { GridView, PageMeta, PhotoRow } from "../event-page";
import type { SamplePhoto, SamplePhotos } from "./sample-kinds";

const ADDED_AGO_MS = 3 * 60 * 60 * 1000;

function photoRow(photo: SamplePhoto, createdAt: number): PhotoRow {
  return {
    pending: 0,
    id: photo.id,
    guest_name: photo.guest,
    created_at: createdAt,
    album_id: photo.album,
    likes: photo.likes,
    comments: photo.comments.length,
    liked: 0,
    mine: 0,
    starred: photo.starred ? 1 : 0,
  };
}

function inOrder(photos: SamplePhoto[], sort: GridView["sort"]): SamplePhoto[] {
  if (sort === "oldest") return [...photos].reverse();
  if (sort === "liked") return [...photos].sort((a, b) => b.likes - a.likes);
  return photos;
}

// Going from Mine to an album, the page still asks for the visitor's own photos. The sample shows the whole album instead.
export function sampleGrid(photos: SamplePhotos, { sort, by, mine, tab }: GridView, now = Date.now()): { photos: PhotoRow[]; meta: PageMeta } {
  const isMineTab = mine && tab === null;
  const byGuest = photos.filter((photo) => !isMineTab && (by === "" || photo.guest === by));
  const inTab = byGuest.filter((photo) => tab === null || (tab === "starred" ? photo.starred : photo.album === tab));
  const rows = inOrder(inTab, sort).map((photo) => photoRow(photo, now - ADDED_AGO_MS));
  return { photos: rows, meta: { total: rows.length, highlights: byGuest.some((photo) => photo.starred) ? 1 : 0, clips: 0 } };
}
